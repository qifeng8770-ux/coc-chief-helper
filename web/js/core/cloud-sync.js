/**
 * 零依赖纯原生 fetch 云同步引擎（Local-First）
 * - 直接调用标准 GoTrue (/auth/v1/*) 与 PostgREST (/rest/v1/*) REST 接口，零外部 CDN 依赖
 * - 全部请求统一带 8000ms AbortController 超时与友好中文错误翻译
 * - mergeLocalAndCloudState 保证游客登录前已有的本地收藏、私藏链接、黑名单与高光手账零丢失
 */

export const CLOUD_SYNC_CONFIG = {
  url: 'https://rvfrplkcxnyfryzxradt.supabase.co',
  anonKey: 'sb_publishable_XGEt8MbORWOB3t5sXDlhiA_HYzHtP4o'
};

const DEFAULT_TIMEOUT_MS = 8000;

const MERGE_LIMITS = {
  favoriteIds: 500,
  customLinks: 200,
  blacklist: 300,
  customMoments: 200,
  growthSnapshots: 60
};

function trimBaseUrl(rawUrl) {
  return String(rawUrl || '').trim().replace(/\/+$/, '');
}

/**
 * 仅当 url 为合法 https:// 地址且 anonKey 非空时返回 true
 */
export function isCloudSyncConfigured(cfg = CLOUD_SYNC_CONFIG) {
  if (!cfg || typeof cfg !== 'object') return false;
  const url = trimBaseUrl(cfg.url);
  const anonKey = String(cfg.anonKey || '').trim();
  if (!url || !anonKey || !url.startsWith('https://')) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch (_) {
    return false;
  }
}

/**
 * 将云端接口 / 网络异常翻译为友好中文提示
 */
export function translateCloudError(errOrMessage, status = 0) {
  const raw =
    typeof errOrMessage === 'string'
      ? errOrMessage
      : String(
          errOrMessage?.error_description ||
            errOrMessage?.msg ||
            errOrMessage?.message ||
            errOrMessage?.error ||
            ''
        );
  const lower = raw.toLowerCase();

  if (errOrMessage?.name === 'AbortError' || /abort|timeout|timed out/.test(lower)) {
    return '云端连接超时（8 秒），请稍后重试';
  }
  if (/failed to fetch|networkerror|network request failed|fetch failed|enotfound|econnrefused/.test(lower)) {
    return '无法连接云同步服务，请检查网络后重试';
  }
  if (/already registered|user_already_exists|already exists|duplicate key/.test(lower)) {
    return '该邮箱已注册，请直接登录';
  }
  if (/password should be at least|weak_password|password.*6/.test(lower)) {
    return '密码长度至少需要 6 位';
  }
  if (/invalid login credentials|invalid_credentials|invalid_grant|wrong password/.test(lower)) {
    return '邮箱或密码错误，请检查后重试';
  }
  if (/email not confirmed|email_not_confirmed/.test(lower)) {
    return '该邮箱尚未完成验证，请先查收验证邮件';
  }
  if (/invalid email|unable to validate email|email address.*invalid/.test(lower)) {
    return '邮箱格式不正确，请检查后重新输入';
  }
  if (status === 429 || /rate limit|too many requests|over_email_send_rate_limit/.test(lower)) {
    return '操作过于频繁，请稍后再试';
  }
  if (status === 401 || /jwt expired|invalid jwt|invalid refresh token|refresh_token_not_found/.test(lower)) {
    return '登录状态已过期，请重新登录';
  }
  if (status === 403 || /permission denied|row-level security/.test(lower)) {
    return '无权限访问该云端数据，请重新登录';
  }
  if (status >= 500) {
    return '云端服务暂时繁忙，请稍后再试';
  }
  if (raw && /[\u4e00-\u9fa5]/.test(raw)) {
    return raw;
  }
  return status ? `云同步请求失败（HTTP ${status}），请稍后重试` : '云同步请求失败，请稍后重试';
}

function assertConfigured(cfg) {
  if (!isCloudSyncConfigured(cfg)) {
    throw new Error('当前未启用云同步服务');
  }
  return {
    baseUrl: trimBaseUrl(cfg.url),
    anonKey: String(cfg.anonKey).trim()
  };
}

function validateEmail(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('邮箱格式不正确，请检查后重新输入');
  }
  return email;
}

function validatePassword(rawPassword, requireMinLength = true) {
  const password = String(rawPassword || '');
  if (!password) {
    throw new Error('请输入密码');
  }
  if (requireMinLength && password.length < 6) {
    throw new Error('密码长度至少需要 6 位');
  }
  return password;
}

function normalizeSessionResponse(data, fallbackEmail = '') {
  const userObj = data?.user && typeof data.user === 'object' ? data.user : {};
  const accessToken = String(data?.access_token || '').trim();
  const refreshToken = String(data?.refresh_token || '').trim();
  const expiresIn = Number(data?.expires_in || 0);
  const rawExpiresAt = Number(data?.expires_at || 0);
  const expiresAt =
    rawExpiresAt > 0
      ? rawExpiresAt > 1e12
        ? rawExpiresAt
        : rawExpiresAt * 1000
      : expiresIn > 0
        ? Date.now() + expiresIn * 1000
        : 0;

  return {
    accessToken,
    refreshToken,
    expiresAt,
    needsEmailConfirm: !accessToken && Boolean(userObj.id || data?.id),
    user: {
      id: String(userObj.id || data?.id || '').trim(),
      email: String(userObj.email || data?.email || fallbackEmail || '').trim().toLowerCase()
    }
  };
}

function extractSessionAuth(session) {
  const accessToken = String(session?.accessToken || session?.access_token || '').trim();
  const userId = String(session?.user?.id || session?.userId || session?.user_id || '').trim();
  if (!accessToken || !userId) {
    throw new Error('登录状态已过期，请重新登录');
  }
  return { accessToken, userId };
}

async function cloudFetchJson(url, { method = 'GET', headers = {}, body, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(500, Number(timeoutMs) || DEFAULT_TIMEOUT_MS));

  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });

    const text = res.status === 204 ? '' : await res.text();
    let parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch (_) {
        parsed = { message: text };
      }
    }

    if (!res.ok) {
      const err = new Error(translateCloudError(parsed || res.statusText, res.status));
      err.status = res.status;
      err.code = parsed?.error_code || parsed?.code || parsed?.error || '';
      throw err;
    }

    return parsed;
  } catch (err) {
    if (err instanceof Error && err.status) {
      throw err;
    }
    throw new Error(translateCloudError(err));
  } finally {
    clearTimeout(timer);
  }
}

// ---------- 邮箱 + 密码身份认证 ----------

function buildPublicAuthHeaders(anonKey) {
  const headers = {
    apikey: anonKey,
    'Content-Type': 'application/json'
  };
  if (!String(anonKey).startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${anonKey}`;
  }
  return headers;
}

export async function signUpWithEmailPassword(email, password, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const safeEmail = validateEmail(email);
  const safePassword = validatePassword(password, true);

  const data = await cloudFetchJson(`${baseUrl}/auth/v1/signup`, {
    method: 'POST',
    headers: buildPublicAuthHeaders(anonKey),
    body: {
      email: safeEmail,
      password: safePassword
    }
  });

  return normalizeSessionResponse(data, safeEmail);
}

export async function signInWithEmailPassword(email, password, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const safeEmail = validateEmail(email);
  const safePassword = validatePassword(password, false);

  const data = await cloudFetchJson(`${baseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: buildPublicAuthHeaders(anonKey),
    body: {
      email: safeEmail,
      password: safePassword
    }
  });

  return normalizeSessionResponse(data, safeEmail);
}

export async function refreshCloudSession(refreshToken, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const token = String(refreshToken || '').trim();
  if (!token) {
    throw new Error('登录状态已过期，请重新登录');
  }

  const data = await cloudFetchJson(`${baseUrl}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: buildPublicAuthHeaders(anonKey),
    body: {
      refresh_token: token
    }
  });

  return normalizeSessionResponse(data);
}

export async function signOutCloud(accessToken, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const token = String(accessToken || '').trim();
  if (!token) return { ok: true };

  await cloudFetchJson(`${baseUrl}/auth/v1/logout`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    }
  });

  return { ok: true };
}

// ---------- 云端档案与成长快照读写 ----------

export async function pullCloudProfile(session, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken, userId } = extractSessionAuth(session);

  const rows = await cloudFetchJson(
    `${baseUrl}/rest/v1/user_profiles?select=*&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
    {
      method: 'GET',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json'
      }
    }
  );

  if (!Array.isArray(rows) || rows.length === 0) return null;
  const row = rows[0];
  return {
    user_id: row.user_id || userId,
    userId: row.user_id || userId,
    payload: row.payload && typeof row.payload === 'object' ? row.payload : {},
    updated_at: row.updated_at || '',
    updatedAt: row.updated_at || ''
  };
}

export async function pushCloudProfile(session, payload, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken, userId } = extractSessionAuth(session);
  const safePayload = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const nowIso = new Date().toISOString();

  const rows = await cloudFetchJson(`${baseUrl}/rest/v1/user_profiles?on_conflict=user_id`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation'
    },
    body: {
      user_id: userId,
      payload: safePayload,
      updated_at: nowIso
    }
  });

  const row = Array.isArray(rows) ? rows[0] : rows;
  return {
    user_id: row?.user_id || userId,
    userId: row?.user_id || userId,
    payload: row?.payload && typeof row.payload === 'object' ? row.payload : safePayload,
    updated_at: row?.updated_at || nowIso,
    updatedAt: row?.updated_at || nowIso
  };
}

function normalizeTagFilter(rawTag) {
  const cleaned = String(rawTag || '').trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
  return cleaned ? `#${cleaned}` : '';
}

export async function pushGrowthSnapshot(session, snapshot, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken, userId } = extractSessionAuth(session);
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('成长快照格式无效');
  }

  const capturedAt = String(snapshot.at || snapshot.captured_at || new Date().toISOString());
  const playerTag = normalizeTagFilter(snapshot.tag || snapshot.player_tag || '') || String(snapshot.tag || '').trim() || '#UNKNOWN';
  const id = String(snapshot.id || `${playerTag.replace('#', '')}_${capturedAt.slice(0, 10)}`).trim();

  const rowBody = {
    id,
    user_id: userId,
    player_tag: playerTag,
    town_hall: Number.isFinite(Number(snapshot.th ?? snapshot.town_hall)) ? Number(snapshot.th ?? snapshot.town_hall) : null,
    hero_sum: Math.max(0, Number(snapshot.heroSum ?? snapshot.hero_sum ?? 0) || 0),
    ready_epics: Math.max(0, Number(snapshot.readyEpics ?? snapshot.ready_epics ?? 0) || 0),
    overall_pct: Math.max(0, Math.min(100, Number(snapshot.overallPct ?? snapshot.overall_pct ?? 0) || 0)),
    snapshot,
    captured_at: capturedAt
  };

  const rows = await cloudFetchJson(`${baseUrl}/rest/v1/village_snapshots?on_conflict=id`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation'
    },
    body: rowBody
  });

  const saved = Array.isArray(rows) ? rows[0] : rows;
  return saved || rowBody;
}

export async function fetchGrowthSnapshots(session, tag = '', cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken } = extractSessionAuth(session);
  const normTag = normalizeTagFilter(tag);
  const tagQuery = normTag ? `&player_tag=eq.${encodeURIComponent(normTag)}` : '';

  const rows = await cloudFetchJson(
    `${baseUrl}/rest/v1/village_snapshots?select=*${tagQuery}&order=captured_at.desc&limit=60`,
    {
      method: 'GET',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json'
      }
    }
  );

  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    const inner = row?.snapshot && typeof row.snapshot === 'object' ? row.snapshot : {};
    return {
      ...inner,
      id: String(row?.id || inner.id || ''),
      tag: String(row?.player_tag || inner.tag || ''),
      th: Number(row?.town_hall ?? inner.th ?? 0) || 0,
      heroSum: Number(row?.hero_sum ?? inner.heroSum ?? 0) || 0,
      readyEpics: Number(row?.ready_epics ?? inner.readyEpics ?? 0) || 0,
      overallPct: Number(row?.overall_pct ?? inner.overallPct ?? 0) || 0,
      at: String(row?.captured_at || inner.at || '')
    };
  });
}

// ---------- Local-First 无损状态合并 ----------

function toTimestampMs(value) {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return 0;
    return value < 1e11 ? value * 1000 : value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 0;
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      return n < 1e11 ? n * 1000 : n;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function getProfileTimestamp(profile) {
  if (!profile || typeof profile !== 'object') return 0;
  return Math.max(
    toTimestampMs(profile.updatedAt),
    toTimestampMs(profile.importedAt),
    toTimestampMs(profile.syncedAt)
  );
}

function hasMeaningfulProfile(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return false;
  if (getProfileTimestamp(profile) > 0) return true;
  if (String(profile.tag || '').trim() && String(profile.tag).trim() !== '未标注标签') return true;
  if (Array.isArray(profile.heroes) && profile.heroes.length > 0) return true;
  if (Array.isArray(profile.readyEpics) && profile.readyEpics.length > 0) return true;
  if (profile.progressStats && typeof profile.progressStats === 'object') return true;
  return false;
}

function cloneShallowObject(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(obj);
    } catch (_) {
      // fallback below
    }
  }
  return JSON.parse(JSON.stringify(obj));
}

function mergeProfiles(localProfile, cloudProfile) {
  const localValid = hasMeaningfulProfile(localProfile);
  const cloudValid = hasMeaningfulProfile(cloudProfile);

  if (!cloudValid && localValid) return cloneShallowObject(localProfile);
  if (!localValid && cloudValid) return cloneShallowObject(cloudProfile);
  if (!localValid && !cloudValid) {
    return cloneShallowObject(localProfile || cloudProfile || null);
  }

  const localTs = getProfileTimestamp(localProfile);
  const cloudTs = getProfileTimestamp(cloudProfile);

  const winner = cloudTs > localTs ? cloneShallowObject(cloudProfile) : cloneShallowObject(localProfile);
  const loser = cloudTs > localTs ? localProfile : cloudProfile;

  // 若同一账号下胜出方缺失 progressStats，从另一方补齐而不覆写主字段
  const winnerTag = normalizeTagFilter(winner?.tag);
  const loserTag = normalizeTagFilter(loser?.tag);
  if (winnerTag && winnerTag === loserTag && !winner.progressStats && loser?.progressStats) {
    winner.progressStats = cloneShallowObject(loser.progressStats);
  }
  return winner;
}

function mergeStringSet(localArr, cloudArr, limit) {
  const out = [];
  const seen = new Set();
  for (const list of [localArr, cloudArr]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (typeof item !== 'string') continue;
      const s = item.trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

function getItemTimestamp(item) {
  if (!item || typeof item !== 'object') return 0;
  return Math.max(
    toTimestampMs(item.updatedAt),
    toTimestampMs(item.at),
    toTimestampMs(item.captured_at),
    toTimestampMs(item.createdAt),
    toTimestampMs(item.addedAt),
    toTimestampMs(item.date)
  );
}

function mergeCollectionById(localArr, cloudArr, { fallbackKey, limit }) {
  const map = new Map();

  const ingest = (list, source) => {
    if (!Array.isArray(list)) return;
    for (const raw of list) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const key = String(raw.id || fallbackKey(raw) || '').trim();
      if (!key) continue;
      const ts = getItemTimestamp(raw);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, { item: cloneShallowObject(raw), ts, source });
      } else if (ts > existing.ts) {
        map.set(key, { item: cloneShallowObject(raw), ts, source });
      } else if (ts === existing.ts && source === 'local') {
        map.set(key, { item: cloneShallowObject(raw), ts, source });
      }
    }
  };

  ingest(localArr, 'local');
  ingest(cloudArr, 'cloud');

  return Array.from(map.values())
    .sort((a, b) => b.ts - a.ts)
    .slice(0, limit)
    .map((entry) => entry.item);
}

/**
 * 纯函数：Local-First 无损合并本地与云端用户状态
 * - profile: 按 updatedAt / importedAt / syncedAt 较新者胜出（云端为空保留本地）
 * - favoriteIds: 并集去重
 * - customLinks / blacklist / customMoments / growthSnapshots: 按稳定 id 并集去重，冲突取较新时间，降序裁剪
 */
export function mergeLocalAndCloudState(localState = {}, cloudState = {}) {
  const local = localState && typeof localState === 'object' ? localState : {};
  const cloud = cloudState && typeof cloudState === 'object' ? cloudState : {};

  const mergedProfile = mergeProfiles(local.profile, cloud.profile);
  const favoriteIds = mergeStringSet(local.favoriteIds, cloud.favoriteIds, MERGE_LIMITS.favoriteIds);

  const customLinks = mergeCollectionById(local.customLinks, cloud.customLinks, {
    fallbackKey: (x) => x.url || x.title || '',
    limit: MERGE_LIMITS.customLinks
  });

  const blacklist = mergeCollectionById(local.blacklist, cloud.blacklist, {
    fallbackKey: (x) => normalizeTagFilter(x.tag) || x.name || '',
    limit: MERGE_LIMITS.blacklist
  });

  const customMoments = mergeCollectionById(local.customMoments, cloud.customMoments, {
    fallbackKey: (x) => `${x.date || ''}_${x.title || ''}`,
    limit: MERGE_LIMITS.customMoments
  });

  const growthSnapshots = mergeCollectionById(local.growthSnapshots, cloud.growthSnapshots, {
    fallbackKey: (x) => `${normalizeTagFilter(x.tag)}_${String(x.at || '').slice(0, 10)}`,
    limit: MERGE_LIMITS.growthSnapshots
  });

  const clanTag = String(local.clanTag || cloud.clanTag || '').trim();

  return {
    profile: mergedProfile,
    favoriteIds,
    customLinks,
    blacklist,
    customMoments,
    growthSnapshots,
    ...(clanTag ? { clanTag } : {})
  };
}
