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
  growthSnapshots: 60,
  honorsCacheByTag: 5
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
  if (raw && /[\u4e00-\u9fa5]/.test(raw) && !/permission denied|row-level security/.test(lower)) {
    return raw;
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
    `${baseUrl}/rest/v1/user_profiles?select=user_id,payload,updated_at&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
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

export function isOfficialClashShareUrl(rawUrl) {
  const text = String(rawUrl || '').trim();
  if (!text || text.length > 1024) return false;
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return parsed.hostname.toLowerCase() === 'link.clashofclans.com';
  } catch (_) {
    return false;
  }
}

function stripUserPrefixFromSnapshotId(rawId, userId = '') {
  let id = String(rawId || '').trim();
  if (!id) return '';
  const uid = String(userId || '').trim();
  if (uid) {
    const prefix = `${uid}_`;
    while (id.startsWith(prefix)) {
      id = id.slice(prefix.length);
    }
  }
  // 兜底剥离历史或其他账号遗留的 UUID_ 或任意账号_snap_ 前缀，保持业务快照 ID 干净可去重
  id = id.replace(/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_)+/i, '');
  id = id.replace(/^.+_(snap_)/, '$1');
  return id;
}

export async function pushGrowthSnapshot(session, snapshot, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken, userId } = extractSessionAuth(session);
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('成长快照格式无效');
  }

  const capturedAt = String(snapshot.at || snapshot.captured_at || new Date().toISOString());
  const playerTag = normalizeTagFilter(snapshot.tag || snapshot.player_tag || '') || String(snapshot.tag || '').trim() || '#UNKNOWN';
  const rawId = String(snapshot.id || `${playerTag.replace('#', '')}_${capturedAt.slice(0, 10)}`).trim();
  const bizId = stripUserPrefixFromSnapshotId(rawId, userId) || `${playerTag.replace('#', '')}_${capturedAt.slice(0, 10)}`;
  const id = `${userId}_${bizId}`;
  const cleanSnapshot = { ...snapshot, id: bizId };

  const rowBody = {
    id,
    user_id: userId,
    player_tag: playerTag,
    town_hall: Number.isFinite(Number(snapshot.th ?? snapshot.town_hall)) ? Number(snapshot.th ?? snapshot.town_hall) : null,
    hero_sum: Math.max(0, Number(snapshot.heroSum ?? snapshot.hero_sum ?? 0) || 0),
    ready_epics: Math.max(0, Number(snapshot.readyEpics ?? snapshot.ready_epics ?? 0) || 0),
    overall_pct: Math.max(0, Math.min(100, Number(snapshot.overallPct ?? snapshot.overall_pct ?? 0) || 0)),
    snapshot: cleanSnapshot,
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
  const { accessToken, userId } = extractSessionAuth(session);
  const normTag = normalizeTagFilter(tag);
  const tagQuery = normTag ? `&player_tag=eq.${encodeURIComponent(normTag)}` : '';

  const rows = await cloudFetchJson(
    `${baseUrl}/rest/v1/village_snapshots?select=id,player_tag,town_hall,hero_sum,ready_epics,overall_pct,snapshot,captured_at${tagQuery}&order=captured_at.desc&limit=40`,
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
    const bizId =
      stripUserPrefixFromSnapshotId(inner.id || row?.id || '', userId) ||
      String(row?.id || inner.id || '');
    return {
      ...inner,
      id: bizId,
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

function mergeGrowthSnapshots(localArr, cloudArr, limit) {
  const map = new Map();
  const ingest = (list, source) => {
    if (!Array.isArray(list)) return;
    for (const raw of list) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const item = cloneShallowObject(raw);
      const cleanId = stripUserPrefixFromSnapshotId(item.id || '');
      if (cleanId) item.id = cleanId;
      const normTag = normalizeTagFilter(item.tag || item.player_tag || '');
      const dateStr = extractSnapshotDate(item);
      // 优先按 标准化标签+日期 去重，确保旧版无前缀与新版带前缀快照合并为同一条
      const key =
        normTag && dateStr
          ? `${normTag}_${dateStr}`
          : cleanId || `${normTag}_${String(item.at || '').slice(0, 10)}`;
      if (!key || key === '_') continue;
      const ts = getItemTimestamp(item);
      const existing = map.get(key);
      if (!existing || ts > existing.ts || (ts === existing.ts && source === 'local')) {
        map.set(key, { item, ts, source });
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

const HONORS_FUTURE_SKEW_MS = 5 * 60 * 1000;

function sanitizePositiveOptionalInt(v, min = 1, max = 10000000) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean' || typeof v === 'object') {
    return null;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < min) return null;
  return Math.min(max, Math.floor(n));
}

function sanitizeHonorsCacheEntry(rawTag, entry, nowMs = Date.now()) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const highlights = entry.highlights;
  if (!highlights || typeof highlights !== 'object' || Array.isArray(highlights)) return null;
  const normTag = normalizeTagFilter(rawTag || highlights.playerTag || '');
  if (!normTag) return null;
  let fetchedAt = toTimestampMs(entry.fetchedAt);
  if (fetchedAt <= 0) return null;
  const safeNow = Number.isFinite(Number(nowMs)) && Number(nowMs) > 0 ? Number(nowMs) : Date.now();
  if (fetchedAt > safeNow + HONORS_FUTURE_SKEW_MS) {
    fetchedAt = safeNow;
  }

  const rawMilestones = Array.isArray(highlights.autoMilestones) ? highlights.autoMilestones : [];
  const autoMilestones = rawMilestones
    .filter((m) => m && typeof m === 'object' && !Array.isArray(m))
    .slice(0, 6)
    .map((m) => ({
      id: String(m.id || '').trim().slice(0, 60),
      date: String(m.date || '').trim().slice(0, 24),
      icon: String(m.icon || '').trim().slice(0, 12),
      title: String(m.title || '').trim().slice(0, 100),
      detail: String(m.detail || '').trim().slice(0, 180),
      tone: String(m.tone || 'gold').trim().slice(0, 20) || 'gold'
    }))
    .filter((m) => m.title);

  const safeNum = (v, min = 0, max = 10000000, fallback = 0) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  return {
    tag: normTag,
    fetchedAt,
    ...(entry.partial === true ? { partial: true } : {}),
    highlights: {
      playerTag: normTag,
      totalAttacks: Math.floor(safeNum(highlights.totalAttacks, 0, 100000, 0)),
      totalTriples: Math.floor(safeNum(highlights.totalTriples, 0, 100000, 0)),
      tripleRate: Math.round(safeNum(highlights.tripleRate, 0, 100, 0) * 10) / 10,
      maxTripleStreak: Math.floor(safeNum(highlights.maxTripleStreak, 0, 10000, 0)),
      fastestTripleSec: sanitizePositiveOptionalInt(highlights.fastestTripleSec, 1, 300),
      fastestTripleTarget: String(highlights.fastestTripleTarget || '').trim().slice(0, 80),
      currentClanTag: normalizeTagFilter(highlights.currentClanTag || ''),
      currentClanName: String(highlights.currentClanName || '').trim().slice(0, 80),
      currentClanJoinDate: String(highlights.currentClanJoinDate || '').trim().slice(0, 24),
      currentClanDays: Math.floor(safeNum(highlights.currentClanDays, 0, 100000, 0)),
      bestLegendTrophies: Math.floor(safeNum(highlights.bestLegendTrophies, 0, 20000, 0)),
      bestLegendRank: sanitizePositiveOptionalInt(highlights.bestLegendRank, 1, 10000000),
      warStars: Math.floor(safeNum(highlights.warStars, 0, 1000000, 0)),
      autoMilestones
    }
  };
}

function shouldPreferHonorsEntry(candidate, existing, candidateSource) {
  if (!existing) return true;
  const candPartial = candidate.partial === true;
  const existPartial = existing.partial === true;
  // 完整缓存始终优先于部分接口失败产生的残缺缓存，避免残缺数据覆盖完整数据
  if (candPartial !== existPartial) {
    return !candPartial;
  }
  if (candidate.fetchedAt !== existing.fetchedAt) {
    return candidate.fetchedAt > existing.fetchedAt;
  }
  return candidateSource === 'local';
}

export function sanitizeHonorsCacheByTag(rawMap, { limit = MERGE_LIMITS.honorsCacheByTag, nowMs = Date.now(), dropPartial = false } = {}) {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return {};
  const byTag = new Map();
  for (const [rawKey, val] of Object.entries(rawMap)) {
    const clean = sanitizeHonorsCacheEntry(rawKey, val, nowMs);
    if (!clean) continue;
    if (dropPartial && clean.partial === true) continue;
    const existing = byTag.get(clean.tag);
    if (shouldPreferHonorsEntry(clean, existing, 'local')) {
      byTag.set(clean.tag, clean);
    }
  }
  const out = {};
  Array.from(byTag.values())
    .sort((a, b) => b.fetchedAt - a.fetchedAt)
    .slice(0, Math.max(1, limit))
    .forEach((entry) => {
      out[entry.tag] = {
        fetchedAt: entry.fetchedAt,
        ...(entry.partial === true ? { partial: true } : {}),
        highlights: entry.highlights
      };
    });
  return out;
}

export function mergeHonorsCacheByTag(localCache, cloudCache, limit = MERGE_LIMITS.honorsCacheByTag, nowMs = Date.now()) {
  const byTag = new Map();
  const ingest = (rawMap, source) => {
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return;
    for (const [rawKey, val] of Object.entries(rawMap)) {
      const clean = sanitizeHonorsCacheEntry(rawKey, val, nowMs);
      if (!clean) continue;
      const existing = byTag.get(clean.tag);
      if (shouldPreferHonorsEntry(clean, existing, source)) {
        byTag.set(clean.tag, clean);
      }
    }
  };
  ingest(localCache, 'local');
  ingest(cloudCache, 'cloud');

  const out = {};
  Array.from(byTag.values())
    .sort((a, b) => b.fetchedAt - a.fetchedAt)
    .slice(0, Math.max(1, limit))
    .forEach((entry) => {
      out[entry.tag] = {
        fetchedAt: entry.fetchedAt,
        ...(entry.partial === true ? { partial: true } : {}),
        highlights: entry.highlights
      };
    });
  return out;
}

/**
 * 纯函数：Local-First 无损合并本地与云端用户状态
 * - profile: 按 updatedAt / importedAt / syncedAt 较新者胜出（云端为空保留本地）
 * - favoriteIds: 并集去重
 * - customLinks / blacklist / customMoments / growthSnapshots: 按稳定 id / 业务主键并集去重，冲突取较新时间，降序裁剪
 * - honorsCacheByTag: 按标准化玩家 #标签 合并生涯高光缓存，同标签取 fetchedAt 较新者，上限保留最近 5 个标签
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

  const growthSnapshots = mergeGrowthSnapshots(
    local.growthSnapshots,
    cloud.growthSnapshots,
    MERGE_LIMITS.growthSnapshots
  );

  const honorsCacheByTag = mergeHonorsCacheByTag(
    local.honorsCacheByTag,
    cloud.honorsCacheByTag,
    MERGE_LIMITS.honorsCacheByTag
  );

  const clanTag = String(local.clanTag || cloud.clanTag || '').trim();

  return {
    profile: mergedProfile,
    favoriteIds,
    customLinks,
    blacklist,
    customMoments,
    growthSnapshots,
    honorsCacheByTag,
    ...(clanTag ? { clanTag } : {})
  };
}

// ---------- Phase 2: 全盟协同 + 社交留存云端接口 ----------

function buildPublicReadHeaders(anonKey) {
  return {
    apikey: anonKey,
    Accept: 'application/json'
  };
}

function buildAuthedHeaders(anonKey, accessToken, extra = {}) {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
    ...extra
  };
}

function isGracefulTableUnavailableError(err, { propagateAuthError = false } = {}) {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  if (code === 'PGRST205' || code === 'PGRST204' || code === '42P01') return true;
  const msg = String(err.message || '');
  if (/does not exist|could not find the table/i.test(msg)) return true;
  const status = Number(err.status || 0);
  if (status === 401 && propagateAuthError) return false;
  return status === 404 || status === 401 || status === 403;
}

function normalizeBlacklistRow(row) {
  const normTag = normalizeTagFilter(row?.player_tag || row?.tag || '') || String(row?.player_tag || row?.tag || '').trim();
  const ts = String(row?.updated_at || row?.addedAt || row?.created_at || '');
  return {
    id: String(row?.id || `bl_${normTag.replace('#', '')}`),
    tag: normTag,
    name: String(row?.player_name || row?.name || normTag),
    category: String(row?.category || '其他违规'),
    reason: String(row?.reason || ''),
    reporterName: String(row?.reporter_name || row?.reporterName || ''),
    reporterClan: String(row?.reporter_clan || row?.reporterClan || ''),
    addedAt: ts,
    updatedAt: ts,
    shared: true
  };
}

function normalizeWarPlanRow(row, fallbackTag = '') {
  if (!row || typeof row !== 'object') return null;
  return {
    clanTag: normalizeTagFilter(row.clan_tag || row.clanTag || fallbackTag) || fallbackTag,
    clanName: String(row.clan_name || row.clanName || ''),
    plans: Array.isArray(row.plans) ? row.plans : [],
    updatedByName: String(row.updated_by_name || row.updatedByName || ''),
    updatedAt: String(row.updated_at || row.updatedAt || '')
  };
}

function normalizeSharedLinkRow(row) {
  return {
    id: String(row?.id || ''),
    kind: row?.kind === 'army' ? 'army' : 'layout',
    village: String(row?.village || 'home'),
    townHall: Number(row?.town_hall ?? row?.townHall ?? 19) || 19,
    title: String(row?.title || ''),
    url: String(row?.url || ''),
    note: String(row?.note || ''),
    authorName: String(row?.author_name || row?.authorName || '匿名首领'),
    authorClan: String(row?.author_clan || row?.authorClan || ''),
    authorTag: normalizeTagFilter(row?.author_tag || row?.authorTag || '') || String(row?.author_tag || row?.authorTag || ''),
    userId: String(row?.user_id || row?.userId || ''),
    likesCount: Math.max(0, Number(row?.likes_count ?? row?.likesCount ?? 0) || 0),
    createdAt: String(row?.created_at || row?.createdAt || '')
  };
}

function normalizeHonorBoardRow(row) {
  const rawFastest = row?.fastest_triple_sec ?? row?.fastestTripleSec;
  const fastestNum = rawFastest === null || rawFastest === undefined || rawFastest === '' ? null : Number(rawFastest);
  return {
    userId: String(row?.user_id || row?.userId || ''),
    playerTag: normalizeTagFilter(row?.player_tag || row?.playerTag || '') || String(row?.player_tag || row?.playerTag || ''),
    nickname: String(row?.nickname || '首领'),
    clanTag: normalizeTagFilter(row?.clan_tag || row?.clanTag || '') || String(row?.clan_tag || row?.clanTag || ''),
    clanName: String(row?.clan_name || row?.clanName || ''),
    townHall: Number(row?.town_hall ?? row?.townHall ?? 19) || 19,
    overallPct: Math.max(0, Math.min(100, Number(row?.overall_pct ?? row?.overallPct ?? 0) || 0)),
    heroSum: Math.max(0, Number(row?.hero_sum ?? row?.heroSum ?? 0) || 0),
    readyEpics: Math.max(0, Number(row?.ready_epics ?? row?.readyEpics ?? 0) || 0),
    mythicCount: Math.max(0, Number(row?.mythic_count ?? row?.mythicCount ?? 0) || 0),
    unlockedBadges: Math.max(0, Number(row?.unlocked_badges ?? row?.unlockedBadges ?? 0) || 0),
    warStars: Math.max(0, Number(row?.war_stars ?? row?.warStars ?? 0) || 0),
    tripleRate: Number(row?.triple_rate ?? row?.tripleRate ?? 0) || 0,
    fastestTripleSec: Number.isFinite(fastestNum) && fastestNum > 0 ? Math.round(fastestNum) : null,
    clanDays: Math.max(0, Number(row?.clan_days ?? row?.clanDays ?? 0) || 0),
    chiefTitle: String(row?.chief_title ?? row?.chiefTitle ?? ''),
    badges: Array.isArray(row?.badges) ? row.badges : [],
    isPublic: row?.is_public !== false && row?.isPublic !== false,
    updatedAt: String(row?.updated_at || row?.updatedAt || '')
  };
}

function normalizeAdminRow(row, fallbackEmail = '') {
  const role = row?.role === 'owner' ? 'owner' : 'admin';
  return {
    email: String(row?.email || fallbackEmail).trim().toLowerCase(),
    userId: String(row?.user_id || row?.userId || '').trim(),
    role,
    clanTag: normalizeTagFilter(row?.clan_tag || row?.clanTag || '') || String(row?.clan_tag || row?.clanTag || ''),
    nickname: String(row?.nickname || ''),
    createdAt: String(row?.created_at || row?.createdAt || '')
  };
}

const HONOR_BOARD_SELECT =
  'user_id,player_tag,nickname,clan_tag,clan_name,town_hall,overall_pct,hero_sum,ready_epics,mythic_count,unlocked_badges,war_stars,triple_rate,fastest_triple_sec,clan_days,chief_title,badges,is_public,updated_at';

// --- 公开只读接口（游客不登录即可调用，仅带 apikey；未建表 404/401 优雅降级） ---

export async function fetchAllianceBlacklist(cfg = CLOUD_SYNC_CONFIG) {
  if (!isCloudSyncConfigured(cfg)) return [];
  const { baseUrl, anonKey } = assertConfigured(cfg);
  try {
    const rows = await cloudFetchJson(
      `${baseUrl}/rest/v1/alliance_blacklist?select=id,player_tag,player_name,category,reason,reporter_name,reporter_clan,created_by,updated_at&order=updated_at.desc&limit=500`,
      {
        method: 'GET',
        headers: buildPublicReadHeaders(anonKey)
      }
    );
    if (!Array.isArray(rows)) return [];
    return rows.map(normalizeBlacklistRow).filter((item) => Boolean(item.tag));
  } catch (err) {
    if (isGracefulTableUnavailableError(err)) return [];
    throw err;
  }
}

export async function fetchAllianceWarPlan(clanTag, cfg = CLOUD_SYNC_CONFIG) {
  const normTag = normalizeTagFilter(clanTag);
  if (!isCloudSyncConfigured(cfg) || !normTag) return null;
  const { baseUrl, anonKey } = assertConfigured(cfg);
  try {
    const rows = await cloudFetchJson(
      `${baseUrl}/rest/v1/alliance_war_plans?select=clan_tag,clan_name,plans,updated_by_name,updated_by,updated_at&clan_tag=eq.${encodeURIComponent(normTag)}&limit=1`,
      {
        method: 'GET',
        headers: buildPublicReadHeaders(anonKey)
      }
    );
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return normalizeWarPlanRow(rows[0], normTag);
  } catch (err) {
    if (isGracefulTableUnavailableError(err)) return null;
    throw err;
  }
}

export async function fetchAllianceSharedLinks({ kind = 'all', townHall = 0, limit = 60 } = {}, cfg = CLOUD_SYNC_CONFIG) {
  if (!isCloudSyncConfigured(cfg)) return [];
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 60));
  const params = [
    'select=id,kind,village,town_hall,title,url,note,author_name,author_clan,author_tag,user_id,likes_count,created_at'
  ];
  if (kind === 'layout' || kind === 'army') {
    params.push(`kind=eq.${encodeURIComponent(kind)}`);
  }
  const thNum = Number(townHall) || 0;
  if (thNum > 0) {
    params.push(`town_hall=eq.${Math.round(thNum)}`);
  }
  params.push('order=likes_count.desc,created_at.desc');
  params.push(`limit=${safeLimit}`);

  try {
    const rows = await cloudFetchJson(
      `${baseUrl}/rest/v1/alliance_shared_links?${params.join('&')}`,
      {
        method: 'GET',
        headers: buildPublicReadHeaders(anonKey)
      }
    );
    if (!Array.isArray(rows)) return [];
    return rows.map(normalizeSharedLinkRow).filter((item) => Boolean(item.id && item.url));
  } catch (err) {
    if (isGracefulTableUnavailableError(err)) return [];
    throw err;
  }
}

export async function fetchChiefHonorsBoard({ limit = 300 } = {}, cfg = CLOUD_SYNC_CONFIG) {
  if (!isCloudSyncConfigured(cfg)) return [];
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 300));
  try {
    const rows = await cloudFetchJson(
      `${baseUrl}/rest/v1/chief_honors_board?select=${HONOR_BOARD_SELECT}&is_public=eq.true&order=overall_pct.desc,hero_sum.desc&limit=${safeLimit}`,
      {
        method: 'GET',
        headers: buildPublicReadHeaders(anonKey)
      }
    );
    if (!Array.isArray(rows)) return [];
    return rows.map(normalizeHonorBoardRow).filter((item) => Boolean(item.playerTag));
  } catch (err) {
    if (isGracefulTableUnavailableError(err)) return [];
    throw err;
  }
}

export async function fetchMyChiefHonorCard(session, cfg = CLOUD_SYNC_CONFIG, { propagateAuthError = false } = {}) {
  if (!isCloudSyncConfigured(cfg)) return null;
  const accessToken = String(session?.accessToken || session?.access_token || '').trim();
  const userId = String(session?.user?.id || session?.userId || session?.user_id || '').trim();
  if (!accessToken || !userId) return null;

  const { baseUrl, anonKey } = assertConfigured(cfg);
  try {
    const rows = await cloudFetchJson(
      `${baseUrl}/rest/v1/chief_honors_board?select=${HONOR_BOARD_SELECT}&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
      {
        method: 'GET',
        headers: buildAuthedHeaders(anonKey, accessToken)
      }
    );
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return normalizeHonorBoardRow(rows[0]);
  } catch (err) {
    if (isGracefulTableUnavailableError(err, { propagateAuthError })) return null;
    throw err;
  }
}

export async function fetchAllianceDailyHistory(clanTag, days = 90, cfg = CLOUD_SYNC_CONFIG) {
  const normTag = normalizeTagFilter(clanTag);
  if (!isCloudSyncConfigured(cfg) || !normTag) return [];
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const safeDays = Math.max(1, Math.min(365, Math.round(Number(days) || 90)));
  const sinceDate = new Date(Date.now() - safeDays * 86400000).toISOString().slice(0, 10);
  try {
    const rows = await cloudFetchJson(
      `${baseUrl}/rest/v1/alliance_daily_history?select=day_date,clan_tag,clan_name,member_count,total_donations,total_received,war_win_streak,raid_medals,suspect_count,snapshot&clan_tag=eq.${encodeURIComponent(normTag)}&day_date=gte.${sinceDate}&order=day_date.asc&limit=${safeDays}`,
      {
        method: 'GET',
        headers: buildPublicReadHeaders(anonKey)
      }
    );
    if (!Array.isArray(rows)) return [];
    return rows.map((row) => ({
      dayDate: String(row?.day_date || ''),
      clanTag: normalizeTagFilter(row?.clan_tag || '') || normTag,
      clanName: String(row?.clan_name || ''),
      memberCount: Number(row?.member_count || 0) || 0,
      totalDonations: Number(row?.total_donations || 0) || 0,
      totalReceived: Number(row?.total_received || 0) || 0,
      warWinStreak: Number(row?.war_win_streak || 0) || 0,
      raidMedals: Number(row?.raid_medals || 0) || 0,
      suspectCount: Number(row?.suspect_count || 0) || 0,
      snapshot: row?.snapshot && typeof row.snapshot === 'object' ? row.snapshot : {}
    }));
  } catch (err) {
    if (isGracefulTableUnavailableError(err)) return [];
    throw err;
  }
}

// --- 认证读写接口（携带 apikey + Authorization: Bearer accessToken） ---

export async function fetchMyAdminRole(session, cfg = CLOUD_SYNC_CONFIG, { propagateAuthError = false } = {}) {
  const fallback = { isAdmin: false, isOwner: false, role: 'member', record: null };
  if (!isCloudSyncConfigured(cfg)) return fallback;
  const accessToken = String(session?.accessToken || session?.access_token || '').trim();
  const userId = String(session?.user?.id || session?.userId || session?.user_id || '').trim();
  const email = String(session?.user?.email || session?.email || '').trim().toLowerCase();
  if (!accessToken || !userId) return fallback;

  const { baseUrl, anonKey } = assertConfigured(cfg);
  try {
    const rows = await cloudFetchJson(
      `${baseUrl}/rest/v1/alliance_admins?select=email,user_id,role,clan_tag,nickname,created_at&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
      {
        method: 'GET',
        headers: buildAuthedHeaders(anonKey, accessToken)
      }
    );
    if (!Array.isArray(rows) || rows.length === 0) return fallback;
    const record = normalizeAdminRow(rows[0], email);
    return {
      isAdmin: true,
      isOwner: record.role === 'owner',
      role: record.role,
      record
    };
  } catch (err) {
    if (isGracefulTableUnavailableError(err, { propagateAuthError })) return fallback;
    throw err;
  }
}

export async function fetchAllianceAdmins(session, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken } = extractSessionAuth(session);
  const rows = await cloudFetchJson(
    `${baseUrl}/rest/v1/alliance_admins?select=email,user_id,role,clan_tag,nickname,created_at&order=created_at.asc`,
    {
      method: 'GET',
      headers: buildAuthedHeaders(anonKey, accessToken)
    }
  );
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => normalizeAdminRow(row));
}

export async function addAllianceAdmin(session, { email, clanTag = '', nickname = '' } = {}, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken } = extractSessionAuth(session);
  const safeEmail = validateEmail(email);
  const selfEmail = String(session?.user?.email || session?.email || '').trim().toLowerCase();
  if (selfEmail && safeEmail === selfEmail) {
    throw new Error('不可降级或覆盖当前超级管理员账号');
  }

  const body = {
    p_email: safeEmail,
    p_nickname: String(nickname || '').trim().slice(0, 40),
    p_clan_tag: normalizeTagFilter(clanTag)
  };

  const rows = await cloudFetchJson(`${baseUrl}/rest/v1/rpc/grant_alliance_admin`, {
    method: 'POST',
    headers: buildAuthedHeaders(anonKey, accessToken, {
      'Content-Type': 'application/json'
    }),
    body
  });
  const saved = Array.isArray(rows) ? rows[0] : rows;
  return normalizeAdminRow(
    saved || { email: safeEmail, role: 'admin', clan_tag: body.p_clan_tag, nickname: body.p_nickname },
    safeEmail
  );
}

export async function removeAllianceAdmin(session, email, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken } = extractSessionAuth(session);
  const safeEmail = validateEmail(email);

  const rows = await cloudFetchJson(
    `${baseUrl}/rest/v1/alliance_admins?email=eq.${encodeURIComponent(safeEmail)}&role=neq.owner`,
    {
      method: 'DELETE',
      headers: buildAuthedHeaders(anonKey, accessToken, {
        Prefer: 'return=representation'
      })
    }
  );
  if (Array.isArray(rows) && rows.length === 0) {
    throw new Error('撤销未生效：记录不存在、为超级管理员或无权限');
  }
  return { ok: true, email: safeEmail };
}

export async function upsertAllianceBlacklistEntry(
  session,
  { tag, name = '', category = '其他违规', reason = '', reporterName = '', reporterClan = '' } = {},
  cfg = CLOUD_SYNC_CONFIG
) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken, userId } = extractSessionAuth(session);
  const normTag = normalizeTagFilter(tag);
  if (!normTag) {
    throw new Error('请输入有效的玩家标签');
  }

  const nowIso = new Date().toISOString();
  const body = {
    id: `bl_${normTag.replace('#', '')}`,
    player_tag: normTag,
    player_name: String(name || normTag).trim().slice(0, 50) || normTag,
    category: String(category || '其他违规').trim().slice(0, 30) || '其他违规',
    reason: String(reason || '').trim().slice(0, 240),
    reporter_name: String(reporterName || '').trim().slice(0, 40),
    reporter_clan: String(reporterClan || '').trim().slice(0, 40),
    created_by: userId,
    updated_at: nowIso
  };

  const rows = await cloudFetchJson(`${baseUrl}/rest/v1/alliance_blacklist?on_conflict=player_tag`, {
    method: 'POST',
    headers: buildAuthedHeaders(anonKey, accessToken, {
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation'
    }),
    body
  });
  const saved = Array.isArray(rows) ? rows[0] : rows;
  return normalizeBlacklistRow(saved || body);
}

export async function deleteAllianceBlacklistEntry(session, playerTag, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken } = extractSessionAuth(session);
  const normTag = normalizeTagFilter(playerTag);
  if (!normTag) {
    throw new Error('请输入有效的玩家标签');
  }

  const rows = await cloudFetchJson(
    `${baseUrl}/rest/v1/alliance_blacklist?player_tag=eq.${encodeURIComponent(normTag)}`,
    {
      method: 'DELETE',
      headers: buildAuthedHeaders(anonKey, accessToken, {
        Prefer: 'return=representation'
      })
    }
  );
  if (Array.isArray(rows) && rows.length === 0) {
    throw new Error('移除未生效：该记录不存在或当前账号无管理员权限');
  }
  return { ok: true, tag: normTag };
}

export async function saveAllianceWarPlan(
  session,
  { clanTag, clanName = '', plans = [], updatedByName = '' } = {},
  cfg = CLOUD_SYNC_CONFIG
) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken, userId } = extractSessionAuth(session);
  const normTag = normalizeTagFilter(clanTag);
  if (!normTag) {
    throw new Error('请选择有效的部落标签');
  }

  const nowIso = new Date().toISOString();
  const body = {
    clan_tag: normTag,
    clan_name: String(clanName || '').trim().slice(0, 50),
    plans: Array.isArray(plans) ? plans : [],
    updated_by_name: String(updatedByName || '').trim().slice(0, 40),
    updated_by: userId,
    updated_at: nowIso
  };

  const rows = await cloudFetchJson(`${baseUrl}/rest/v1/alliance_war_plans?on_conflict=clan_tag`, {
    method: 'POST',
    headers: buildAuthedHeaders(anonKey, accessToken, {
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation'
    }),
    body
  });
  const saved = Array.isArray(rows) ? rows[0] : rows;
  return normalizeWarPlanRow(saved || body, normTag);
}

export async function publishAllianceSharedLink(
  session,
  { kind = 'layout', village = 'home', townHall = 19, title = '', url = '', note = '', authorName = '', authorClan = '', authorTag = '' } = {},
  cfg = CLOUD_SYNC_CONFIG
) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken, userId } = extractSessionAuth(session);
  const safeTitle = String(title || '').trim();
  const safeUrl = String(url || '').trim();
  if (!safeTitle) {
    throw new Error('请填写分享标题');
  }
  if (!isOfficialClashShareUrl(safeUrl)) {
    throw new Error('仅支持提交官方 https://link.clashofclans.com/ 链接');
  }

  const id = `sh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const body = {
    id,
    kind: kind === 'army' ? 'army' : 'layout',
    village: String(village || 'home').trim() || 'home',
    town_hall: Math.max(1, Math.min(25, Math.round(Number(townHall) || 19))),
    title: safeTitle.slice(0, 80),
    url: safeUrl,
    note: String(note || '').trim().slice(0, 240),
    author_name: String(authorName || '匿名首领').trim().slice(0, 40) || '匿名首领',
    author_clan: String(authorClan || '').trim().slice(0, 40),
    author_tag: normalizeTagFilter(authorTag),
    user_id: userId
  };

  const rows = await cloudFetchJson(`${baseUrl}/rest/v1/alliance_shared_links`, {
    method: 'POST',
    headers: buildAuthedHeaders(anonKey, accessToken, {
      'Content-Type': 'application/json',
      Prefer: 'return=representation'
    }),
    body
  });
  const saved = Array.isArray(rows) ? rows[0] : rows;
  return normalizeSharedLinkRow(saved || body);
}

export async function deleteAllianceSharedLink(session, id, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken } = extractSessionAuth(session);
  const safeId = String(id || '').trim();
  if (!safeId) {
    throw new Error('缺少分享条目编号');
  }

  const rows = await cloudFetchJson(
    `${baseUrl}/rest/v1/alliance_shared_links?id=eq.${encodeURIComponent(safeId)}`,
    {
      method: 'DELETE',
      headers: buildAuthedHeaders(anonKey, accessToken, {
        Prefer: 'return=representation'
      })
    }
  );
  if (Array.isArray(rows) && rows.length === 0) {
    throw new Error('删除未生效：记录不存在或无操作权限');
  }
  return { ok: true, id: safeId };
}

export async function fetchMyLikedLinkIds(session, cfg = CLOUD_SYNC_CONFIG, { propagateAuthError = false } = {}) {
  if (!isCloudSyncConfigured(cfg)) return [];
  const accessToken = String(session?.accessToken || session?.access_token || '').trim();
  const userId = String(session?.user?.id || session?.userId || session?.user_id || '').trim();
  if (!accessToken || !userId) return [];

  const { baseUrl, anonKey } = assertConfigured(cfg);
  try {
    const rows = await cloudFetchJson(
      `${baseUrl}/rest/v1/alliance_link_likes?select=link_id&user_id=eq.${encodeURIComponent(userId)}`,
      {
        method: 'GET',
        headers: buildAuthedHeaders(anonKey, accessToken)
      }
    );
    if (!Array.isArray(rows)) return [];
    return rows.map((row) => String(row?.link_id || '').trim()).filter(Boolean);
  } catch (err) {
    if (isGracefulTableUnavailableError(err, { propagateAuthError })) return [];
    throw err;
  }
}

export async function toggleAllianceLinkLike(session, linkId, currentlyLiked, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken, userId } = extractSessionAuth(session);
  const safeLinkId = String(linkId || '').trim();
  if (!safeLinkId) {
    throw new Error('缺少分享条目编号');
  }

  if (currentlyLiked) {
    await cloudFetchJson(
      `${baseUrl}/rest/v1/alliance_link_likes?link_id=eq.${encodeURIComponent(safeLinkId)}&user_id=eq.${encodeURIComponent(userId)}`,
      {
        method: 'DELETE',
        headers: buildAuthedHeaders(anonKey, accessToken)
      }
    );
    return { linkId: safeLinkId, liked: false, delta: -1 };
  }

  await cloudFetchJson(`${baseUrl}/rest/v1/alliance_link_likes?on_conflict=link_id,user_id`, {
    method: 'POST',
    headers: buildAuthedHeaders(anonKey, accessToken, {
      'Content-Type': 'application/json',
      Prefer: 'resolution=ignore-duplicates,return=minimal'
    }),
    body: {
      link_id: safeLinkId,
      user_id: userId
    }
  });
  return { linkId: safeLinkId, liked: true, delta: 1 };
}

export async function upsertMyChiefHonorCard(session, card = {}, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken, userId } = extractSessionAuth(session);
  const playerTag = normalizeTagFilter(card?.playerTag || card?.player_tag || card?.tag || '');
  if (!playerTag) {
    throw new Error('请先同步你的村庄标签后再上榜');
  }

  const rawFastest = card?.fastestTripleSec ?? card?.fastest_triple_sec;
  const fastestNum = rawFastest === null || rawFastest === undefined || rawFastest === '' ? null : Number(rawFastest);
  const nowIso = new Date().toISOString();

  const body = {
    user_id: userId,
    player_tag: playerTag,
    nickname: String(card?.nickname || card?.name || playerTag).trim().slice(0, 40) || playerTag,
    clan_tag: normalizeTagFilter(card?.clanTag || card?.clan_tag || ''),
    clan_name: String(card?.clanName || card?.clan_name || '').trim().slice(0, 40),
    town_hall: Math.max(1, Math.min(25, Math.round(Number(card?.townHall ?? card?.town_hall ?? 19) || 19))),
    overall_pct: Math.max(0, Math.min(100, Math.round(Number(card?.overallPct ?? card?.overall_pct ?? 0) || 0))),
    hero_sum: Math.max(0, Math.round(Number(card?.heroSum ?? card?.hero_sum ?? 0) || 0)),
    ready_epics: Math.max(0, Math.round(Number(card?.readyEpics ?? card?.ready_epics ?? 0) || 0)),
    mythic_count: Math.max(0, Math.round(Number(card?.mythicCount ?? card?.mythic_count ?? 0) || 0)),
    unlocked_badges: Math.max(0, Math.round(Number(card?.unlockedBadges ?? card?.unlocked_badges ?? 0) || 0)),
    war_stars: Math.max(0, Math.round(Number(card?.warStars ?? card?.war_stars ?? 0) || 0)),
    triple_rate: Number((Number(card?.tripleRate ?? card?.triple_rate ?? 0) || 0).toFixed(1)),
    fastest_triple_sec: Number.isFinite(fastestNum) && fastestNum > 0 ? Math.round(fastestNum) : null,
    clan_days: Math.max(0, Math.round(Number(card?.clanDays ?? card?.clan_days ?? 0) || 0)),
    chief_title: String(card?.chiefTitle ?? card?.chief_title ?? '').trim().slice(0, 60),
    badges: Array.isArray(card?.badges) ? card.badges.slice(0, 12) : [],
    is_public: card?.isPublic !== false && card?.is_public !== false,
    updated_at: nowIso
  };

  const rows = await cloudFetchJson(`${baseUrl}/rest/v1/chief_honors_board?on_conflict=user_id`, {
    method: 'POST',
    headers: buildAuthedHeaders(anonKey, accessToken, {
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation'
    }),
    body
  });
  const saved = Array.isArray(rows) ? rows[0] : rows;
  return normalizeHonorBoardRow(saved || body);
}

export async function deleteMyChiefHonorCard(session, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertConfigured(cfg);
  const { accessToken, userId } = extractSessionAuth(session);

  await cloudFetchJson(
    `${baseUrl}/rest/v1/chief_honors_board?user_id=eq.${encodeURIComponent(userId)}`,
    {
      method: 'DELETE',
      headers: buildAuthedHeaders(anonKey, accessToken)
    }
  );
  return { ok: true, userId };
}

// ---------- 纯辅助函数（UI 渲染与跨模块共用） ----------

/**
 * 合并本地私有黑名单与 13 盟全员共享黑名单：
 * - 按标准化 #TAG 去重
 * - 全盟共享条目优先，标记 shared: true
 * - 本地私有条目标记 shared: false
 */
export function mergeBlacklistWithAlliance(localList = [], allianceList = []) {
  const map = new Map();

  if (Array.isArray(allianceList)) {
    for (const raw of allianceList) {
      if (!raw || typeof raw !== 'object') continue;
      const normTag = normalizeTagFilter(raw.tag || raw.player_tag || '');
      const key = normTag || String(raw.id || raw.name || '').trim();
      if (!key) continue;
      const item = cloneShallowObject(raw);
      item.tag = normTag || String(raw.tag || raw.player_tag || '').trim();
      item.shared = true;
      map.set(key, item);
    }
  }

  if (Array.isArray(localList)) {
    for (const raw of localList) {
      if (!raw || typeof raw !== 'object') continue;
      const normTag = normalizeTagFilter(raw.tag || raw.player_tag || '');
      const key = normTag || String(raw.id || raw.name || '').trim();
      if (!key || map.has(key)) continue;
      const item = cloneShallowObject(raw);
      item.tag = normTag || String(raw.tag || raw.player_tag || '').trim();
      item.shared = false;
      map.set(key, item);
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (Boolean(a.shared) !== Boolean(b.shared)) {
      return a.shared ? -1 : 1;
    }
    return getItemTimestamp(b) - getItemTimestamp(a);
  });
}

function extractSnapshotDate(snap) {
  const raw = String(snap?.at || snap?.captured_at || snap?.date || '').trim();
  const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const ts = toTimestampMs(raw);
  if (ts > 0) {
    return new Date(ts).toISOString().slice(0, 10);
  }
  return '';
}

function readSnapshotMetric(snap, metric) {
  if (metric === 'heroSum') {
    const raw = Number(snap?.heroSum ?? snap?.hero_sum ?? 0);
    if (!Number.isFinite(raw)) return null;
    return Math.max(0, Math.min(2000, Math.round(raw)));
  }
  if (metric === 'readyEpics') {
    const raw = Number(snap?.readyEpics ?? snap?.ready_epics ?? 0);
    if (!Number.isFinite(raw)) return null;
    return Math.max(0, Math.min(100, Math.round(raw)));
  }
  const raw = Number(snap?.overallPct ?? snap?.overall_pct ?? 0);
  if (!Number.isFinite(raw)) return null;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

/**
 * 构建个人成长趋势折线图数据序列：
 * - 按同玩家标签过滤，按 YYYY-MM-DD 升序去重（同日取最新一条）
 * - metric 支持 'overallPct' | 'heroSum' | 'readyEpics'
 */
export function buildGrowthChartSeries(snapshots = [], playerTag = '', metric = 'overallPct') {
  const safeMetric = metric === 'heroSum' || metric === 'readyEpics' ? metric : 'overallPct';
  const normFilter = normalizeTagFilter(playerTag);

  if (!Array.isArray(snapshots) || snapshots.length === 0) {
    return {
      metric: safeMetric,
      points: [],
      minVal: 0,
      maxVal: 0,
      latestVal: 0,
      deltaFromFirst: 0
    };
  }

  const byDate = new Map();
  for (const snap of snapshots) {
    if (!snap || typeof snap !== 'object') continue;
    if (normFilter) {
      const snapTag = normalizeTagFilter(snap.tag || snap.player_tag || '');
      if (snapTag !== normFilter) continue;
    }
    const date = extractSnapshotDate(snap);
    if (!date) continue;
    const value = readSnapshotMetric(snap, safeMetric);
    if (value === null) continue;
    const ts = Math.max(toTimestampMs(snap.at), toTimestampMs(snap.captured_at), toTimestampMs(date));
    const existing = byDate.get(date);
    if (!existing || ts >= existing.ts) {
      byDate.set(date, { date, ts, value });
    }
  }

  const sorted = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  const points = sorted.map((entry) => ({
    date: entry.date,
    label: entry.date.slice(5).replace('-', '/'),
    value: entry.value
  }));

  if (points.length === 0) {
    return {
      metric: safeMetric,
      points: [],
      minVal: 0,
      maxVal: 0,
      latestVal: 0,
      deltaFromFirst: 0
    };
  }

  const values = points.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const latestVal = values[values.length - 1];
  const deltaFromFirst = Number((latestVal - values[0]).toFixed(1));

  return {
    metric: safeMetric,
    points,
    minVal,
    maxVal,
    latestVal,
    deltaFromFirst
  };
}
