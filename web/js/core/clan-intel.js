/**
 * 部落情报与首领管理核心引擎
 * - ClashKing 公开零鉴权接口封装（5 分钟内存 TTL 缓存 + 超时控制 + 可注入 fetchImpl）
 * - 查间谍风险评估（敌方历史轨迹 / 14 天潜伏期 / 敌方名单 / 30 天高频跳槽 / 黑名单联动）
 * - 部落战攻防反侧归属聚合、全员三星率与漏刀统计、群播报文案生成
 * - 招人背调战力画像、CWL 历届与实时额外奖章推荐
 * - 排兵备注一键导入/指令导出、捐兵文本解析/统计分析/红黑榜生成
 */

export const CLASHKING_API_BASE = 'https://api.clashk.ing';

export const BLACKLIST_CATEGORIES = [
  '间谍嫌疑',
  '部落战漏刀',
  '只收不捐',
  '恶意退部',
  '其他违规'
];

const CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 12000;
const _intelCache = new Map();

function round1(num) {
  return Math.round((Number(num) || 0) * 10) / 10;
}

function round2(num) {
  return Math.round((Number(num) || 0) * 100) / 100;
}

function cloneSafe(value) {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

function extractItems(input) {
  if (Array.isArray(input)) return input;
  if (input && Array.isArray(input.items)) return input.items;
  return [];
}

function formatDateShort(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatYearMonth(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * 判断一场战争记录是否属于 CWL 部落对战联赛轮次。
 * ClashKing `/war/{tag}/previous` 返回的 CWL 轮次带 `tag` 或 `warStartTime`，且常无 `attacksPerMember`（实为每人 1 刀）。
 */
export function isCwlWar(war) {
  return Boolean(war && (war.tag || war.warStartTime || Number(war.attacksPerMember) === 1));
}

/**
 * 规范化部落/玩家标签：去空格转大写，仅保留字母数字，自动补前置 #。
 * 保留原始字符（不静默把字母 O 改成 0），避免掩盖输入错误。
 */
export function normalizeTag(raw) {
  if (raw === null || raw === undefined) return '';
  const cleaned = String(raw).trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!cleaned) return '';
  return `#${cleaned}`;
}

/**
 * 将标签规范化后做 URL 编码。
 */
export function encodeTag(tag) {
  const normalized = normalizeTag(tag);
  return normalized ? encodeURIComponent(normalized) : '';
}

/**
 * 解析 Supercell 紧凑时间格式（如 20261222T062024.000Z）与标准/ClashKing ISO 时间字符串。
 */
export function parseCoCTime(str) {
  if (str instanceof Date) {
    return Number.isNaN(str.getTime()) ? null : new Date(str.getTime());
  }
  if (typeof str !== 'string') return null;
  const trimmed = str.trim();
  if (!trimmed) return null;

  // Supercell 格式：20261222T062024.000Z 或 20261222T062024Z
  const scMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/i.exec(trimmed);
  if (scMatch) {
    const [, y, mo, d, h, mi, s, frac = '000', tz = 'Z'] = scMatch;
    const ms = frac.slice(0, 3).padEnd(3, '0');
    const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}.${ms}${tz.toUpperCase()}`;
    const dt = new Date(iso);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  // ClashKing 常见无时区微秒格式：2025-08-29T11:16:28.718000 -> 按 UTC 解析
  const isoNoTzMatch = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d+))?$/.exec(trimmed);
  if (isoNoTzMatch) {
    const [, datePart, timePart, frac = '000'] = isoNoTzMatch;
    const ms = frac.slice(0, 3).padEnd(3, '0');
    const dt = new Date(`${datePart}T${timePart}.${ms}Z`);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const dt = new Date(trimmed);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * 清空 5 分钟内存 TTL 接口缓存。
 */
export function clearIntelCache() {
  _intelCache.clear();
}

async function fetchClashKingJson(path, {
  fetchImpl = globalThis.fetch,
  emptyValue = null,
  expectList = false,
  timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) {
  const url = `${CLASHKING_API_BASE}${path}`;
  const nowMs = Date.now();
  const cached = _intelCache.get(url);
  if (cached && cached.expiresAt > nowMs) {
    return cloneSafe(cached.value);
  }

  const fn = fetchImpl || globalThis.fetch;
  if (typeof fn !== 'function') {
    throw new Error('当前环境不支持网络请求（缺少 fetch 实现）');
  }

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timer = null;
  if (controller && timeoutMs > 0) {
    timer = setTimeout(() => controller.abort(), timeoutMs);
  }

  let response;
  try {
    response = await fn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {})
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('请求 ClashKing 数据超时，请稍后重试');
    }
    throw new Error(`网络请求失败，无法连接 ClashKing 服务：${err?.message || '未知网络错误'}`);
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (!response) {
    throw new Error('ClashKing 接口未返回有效响应');
  }

  if (response.status === 404 || response.status === 204) {
    return cloneSafe(emptyValue);
  }

  if (!response.ok) {
    throw new Error(`ClashKing 接口返回异常（HTTP ${response.status}），请稍后重试`);
  }

  let parsed;
  if (typeof response.text === 'function') {
    const rawText = await response.text();
    if (!rawText || !rawText.trim()) {
      return cloneSafe(emptyValue);
    }
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new Error('ClashKing 接口返回内容不是合法 JSON');
    }
  } else if (typeof response.json === 'function') {
    parsed = await response.json();
  } else {
    return cloneSafe(emptyValue);
  }

  let result;
  if (parsed === null || parsed === undefined) {
    result = cloneSafe(emptyValue);
  } else if (expectList) {
    if (Array.isArray(parsed)) {
      result = { items: parsed };
    } else if (typeof parsed === 'object') {
      result = { ...parsed, items: Array.isArray(parsed.items) ? parsed.items : [] };
    } else {
      result = cloneSafe(emptyValue);
    }
  } else {
    result = parsed;
  }

  _intelCache.set(url, {
    value: cloneSafe(result),
    expiresAt: Date.now() + CACHE_TTL_MS
  });
  return cloneSafe(result);
}

export async function fetchCurrentWarBasic(clanTag, fetchImpl = globalThis.fetch) {
  const enc = encodeTag(clanTag);
  if (!enc) return null;
  return fetchClashKingJson(`/v2/war/${enc}/basic`, {
    fetchImpl,
    emptyValue: null
  });
}

export async function fetchPreviousWars(clanTag, limit = 60, fetchImpl = globalThis.fetch) {
  let resolvedLimit = limit;
  let resolvedFetch = fetchImpl;
  if (typeof limit === 'function') {
    resolvedFetch = limit;
    resolvedLimit = 60;
  }
  const enc = encodeTag(clanTag);
  if (!enc) return { items: [] };
  const safeLimit = Math.max(1, Math.min(200, Number(resolvedLimit) || 60));
  return fetchClashKingJson(`/war/${enc}/previous?limit=${safeLimit}`, {
    fetchImpl: resolvedFetch,
    emptyValue: { items: [] },
    expectList: true
  });
}

export async function fetchClanMemberJoins(clanTag, fetchImpl = globalThis.fetch) {
  const norm = normalizeTag(clanTag);
  const enc = encodeTag(norm);
  if (!enc) return { clanTag: '', items: [] };
  try {
    const raw = await fetchClashKingJson(`/v2/clan/${enc}/member-joins`, {
      fetchImpl,
      emptyValue: null,
      expectList: true
    });
    if (!raw || typeof raw !== 'object') {
      return { clanTag: norm, items: [] };
    }
    return {
      ...raw,
      clanTag: normalizeTag(raw.clanTag || raw.clan_tag || norm) || norm,
      observedAt: raw.observedAt || raw.observed_at || '',
      items: Array.isArray(raw.items) ? raw.items : []
    };
  } catch {
    return { clanTag: norm, items: [] };
  }
}

export async function fetchClanRecords(clanTag, fetchImpl = globalThis.fetch) {
  const enc = encodeTag(clanTag);
  if (!enc) return null;
  try {
    const raw = await fetchClashKingJson(`/v2/clan/${enc}/records`, {
      fetchImpl,
      emptyValue: null
    });
    if (!raw || typeof raw !== 'object') return null;
    return {
      ...raw,
      clanPoints: raw.clanPoints ?? raw.clan_points ?? null,
      warWinStreak: raw.warWinStreak ?? raw.war_win_streak ?? null
    };
  } catch {
    return null;
  }
}

export async function fetchPlayerJoinLeave(playerTag, limit = 80, fetchImpl = globalThis.fetch) {
  let resolvedLimit = limit;
  let resolvedFetch = fetchImpl;
  if (typeof limit === 'function') {
    resolvedFetch = limit;
    resolvedLimit = 80;
  }
  const enc = encodeTag(playerTag);
  if (!enc) return { items: [] };
  const safeLimit = Math.max(1, Math.min(200, Number(resolvedLimit) || 80));
  return fetchClashKingJson(`/player/${enc}/join-leave?limit=${safeLimit}`, {
    fetchImpl: resolvedFetch,
    emptyValue: { items: [] },
    expectList: true
  });
}

export async function fetchClanJoinLeave(clanTag, limit = 80, fetchImpl = globalThis.fetch) {
  let resolvedLimit = limit;
  let resolvedFetch = fetchImpl;
  if (typeof limit === 'function') {
    resolvedFetch = limit;
    resolvedLimit = 80;
  }
  const enc = encodeTag(clanTag);
  if (!enc) return { items: [] };
  const safeLimit = Math.max(1, Math.min(200, Number(resolvedLimit) || 80));
  return fetchClashKingJson(`/clan/${enc}/join-leave?limit=${safeLimit}`, {
    fetchImpl: resolvedFetch,
    emptyValue: { items: [] },
    expectList: true
  });
}

export async function fetchPlayerWarHits(playerTag, limit = 40, fetchImpl = globalThis.fetch) {
  let resolvedLimit = limit;
  let resolvedFetch = fetchImpl;
  if (typeof limit === 'function') {
    resolvedFetch = limit;
    resolvedLimit = 40;
  }
  const enc = encodeTag(playerTag);
  if (!enc) return { items: [] };
  const safeLimit = Math.max(1, Math.min(100, Number(resolvedLimit) || 40));
  return fetchClashKingJson(`/player/${enc}/warhits?limit=${safeLimit}`, {
    fetchImpl: resolvedFetch,
    emptyValue: { items: [] },
    expectList: true
  });
}

export async function fetchCwlSeasons(clanTag, fetchImpl = globalThis.fetch) {
  const enc = encodeTag(clanTag);
  if (!enc) return { items: [] };
  return fetchClashKingJson(`/v2/cwl/${enc}/seasons`, {
    fetchImpl,
    emptyValue: { items: [] },
    expectList: true
  });
}

export async function fetchCwlGroup(clanTag, fetchImpl = globalThis.fetch) {
  const enc = encodeTag(clanTag);
  if (!enc) return null;
  return fetchClashKingJson(`/cwl/${enc}/group`, {
    fetchImpl,
    emptyValue: null
  });
}

export async function fetchCwlSeasonArchive(clanTag, season, fetchImpl = globalThis.fetch) {
  const enc = encodeTag(clanTag);
  const seasonStr = String(season || '').trim();
  if (!enc || !seasonStr) return null;
  try {
    return await fetchClashKingJson(`/cwl/${enc}/${encodeURIComponent(seasonStr)}`, {
      fetchImpl,
      emptyValue: null
    });
  } catch {
    return null;
  }
}

export async function fetchPlayerLegendSeason(playerTag, fetchImpl = globalThis.fetch) {
  const enc = encodeTag(playerTag);
  if (!enc) return null;
  return fetchClashKingJson(`/v2/player/${enc}/legend/season`, {
    fetchImpl,
    emptyValue: null
  });
}

export async function fetchPlayerLegendSeries(playerTag, fetchImpl = globalThis.fetch) {
  const norm = normalizeTag(playerTag);
  const enc = encodeTag(norm);
  if (!enc) return { tag: '', items: [] };
  const raw = await fetchClashKingJson(`/v2/player/${enc}/legend/series`, {
    fetchImpl,
    emptyValue: null,
    expectList: true
  });
  if (!raw || typeof raw !== 'object') return { tag: norm, items: [] };
  return {
    ...raw,
    tag: normalizeTag(raw.tag || norm) || norm,
    items: Array.isArray(raw.items) ? raw.items : []
  };
}

export async function fetchPlayerLegendHistory(playerTag, fetchImpl = globalThis.fetch) {
  const enc = encodeTag(playerTag);
  if (!enc) return { items: [] };
  const raw = await fetchClashKingJson(`/v2/player/${enc}/legend-history`, {
    fetchImpl,
    emptyValue: { items: [] },
    expectList: true
  });
  if (!raw || typeof raw !== 'object') return { items: [] };
  return {
    ...raw,
    items: Array.isArray(raw.items) ? raw.items : []
  };
}

export async function fetchClanDonationsSummary(clanTag, fetchImpl = globalThis.fetch) {
  const enc = encodeTag(clanTag);
  if (!enc) return null;
  const raw = await fetchClashKingJson(`/v2/clan/${enc}/donations/summary`, {
    fetchImpl,
    emptyValue: null
  });
  if (!raw || typeof raw !== 'object') return null;
  return {
    ...raw,
    donated: Number(raw.donated) || 0,
    received: Number(raw.received) || 0,
    observations: Number(raw.observations) || 0
  };
}

/**
 * 清洗并去重玩家进退记录，按时间倒序排列。
 */
function normalizeJoinLeaveEvents(rawHistory, { enemyClanTag = '', ownClanTag = '', nowDate = new Date() } = {}) {
  const items = extractItems(rawHistory);
  const normEnemy = normalizeTag(enemyClanTag);
  const normOwn = normalizeTag(ownClanTag);
  const nowMs = nowDate instanceof Date && !Number.isNaN(nowDate.getTime()) ? nowDate.getTime() : Date.now();

  const mapped = [];
  for (const ev of items) {
    if (!ev || typeof ev !== 'object') continue;
    const clanTag = normalizeTag(ev.clan || ev.clanTag || '');
    const clanName = String(ev.clan_name || ev.clanName || '').trim();
    const rawType = String(ev.type || '').trim().toLowerCase();
    const type = rawType === 'join' || rawType === 'leave' ? rawType : (rawType || 'unknown');
    const date = parseCoCTime(ev.time);
    const timestamp = date ? date.getTime() : 0;
    const daysAgo = date ? Math.max(0, (nowMs - timestamp) / 86400000) : null;

    mapped.push({
      name: String(ev.name || '').trim(),
      playerTag: normalizeTag(ev.tag || ''),
      th: Number(ev.th || ev.townhallLevel) || 0,
      time: ev.time || '',
      timestamp,
      dateText: date ? formatDateShort(date) : '',
      clanTag,
      clanName,
      type,
      typeLabel: type === 'join' ? '加入' : (type === 'leave' ? '离开' : '变动'),
      daysAgo: daysAgo === null ? null : round1(daysAgo),
      isEnemy: Boolean(normEnemy && clanTag && clanTag === normEnemy),
      isOwn: Boolean(normOwn && clanTag && clanTag === normOwn)
    });
  }

  // 时间倒序（最新在前）
  mapped.sort((a, b) => b.timestamp - a.timestamp);

  // 去噪：同部落同动作在 60 秒内重复上报仅保留一条
  const deduped = [];
  for (const item of mapped) {
    const prev = deduped.find(
      (x) =>
        x.clanTag === item.clanTag &&
        x.type === item.type &&
        Math.abs(x.timestamp - item.timestamp) <= 60 * 1000
    );
    if (!prev) {
      deduped.push(item);
    } else if (!prev.clanName && item.clanName) {
      prev.clanName = item.clanName;
    }
  }
  return deduped;
}

/**
 * 按「停留/跳槽」模型统计跳槽次数，避免同一时刻 leave A + join B 或同部落 join+leave 被重复双计。
 */
function countClanHops(events, maxDays = null) {
  const filtered = maxDays === null
    ? events
    : events.filter((ev) => ev.daysAgo !== null && ev.daysAgo <= maxDays);

  if (filtered.length === 0) return 0;

  // 按时间正序扫描
  const chrono = [...filtered].sort((a, b) => a.timestamp - b.timestamp);
  const joins = chrono.filter((ev) => ev.type === 'join');
  const joinedClans = new Set();

  let hops = 0;
  for (const ev of chrono) {
    if (ev.type === 'join') {
      hops += 1;
      if (ev.clanTag) joinedClans.add(ev.clanTag);
    } else if (ev.type === 'leave') {
      // 若是离开此前已计入的 join 部落，视为同一次停留结束
      if (ev.clanTag && joinedClans.has(ev.clanTag)) {
        joinedClans.delete(ev.clanTag);
        continue;
      }
      // 若 15 分钟内紧跟一条 join（典型换部双事件），不重复计数
      const pairedJoin = joins.some((j) => Math.abs(j.timestamp - ev.timestamp) <= 15 * 60 * 1000);
      if (!pairedJoin) {
        hops += 1;
      }
    }
  }
  return hops;
}

/**
 * 查间谍核心评估算法。
 */
export function analyzeSpyRisk({
  playerTag,
  playerHistory = [],
  enemyClanTag = '',
  ownClanTag = '',
  enemyMemberTags = [],
  blacklist = [],
  allianceDirectory = null,
  now = new Date()
} = {}) {
  const normPlayerTag = normalizeTag(playerTag);
  const normEnemyTag = normalizeTag(enemyClanTag);
  const normOwnTag = normalizeTag(ownClanTag);
  const nowDate = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();

  const cleaned = normalizeJoinLeaveEvents(playerHistory, {
    enemyClanTag: normEnemyTag,
    ownClanTag: normOwnTag,
    nowDate
  });

  const blacklistHit = normPlayerTag
    ? (Array.isArray(blacklist) ? blacklist : []).find(
        (entry) => entry && normalizeTag(entry.tag) === normPlayerTag
      ) || null
    : null;

  let allyHit = null;
  if (normPlayerTag && allianceDirectory && typeof allianceDirectory === 'object') {
    const rawAlly =
      allianceDirectory[normPlayerTag] ||
      allianceDirectory[normPlayerTag.slice(1)] ||
      null;
    if (rawAlly && typeof rawAlly === 'object') {
      allyHit = {
        clanTag: normalizeTag(rawAlly.clanTag || ''),
        clanName: String(rawAlly.clanName || '').trim(),
        name: String(rawAlly.name || '').trim(),
        roleLabel: String(rawAlly.roleLabel || '成员').trim() || '成员',
        th: Number(rawAlly.th ?? rawAlly.townHallLevel ?? 0) || 0
      };
    }
  }

  const latestEventWithName = cleaned.find((e) => e.name);
  const latestEventWithTh = cleaned.find((e) => e.th > 0);
  const playerName =
    latestEventWithName?.name ||
    String(blacklistHit?.name || '').trim() ||
    String(allyHit?.name || '').trim() ||
    '';
  const latestTh = latestEventWithTh?.th || allyHit?.th || 0;

  const matchedEnemyEvents = cleaned.filter((e) => e.isEnemy);
  const normEnemyMembers = new Set(
    (Array.isArray(enemyMemberTags) ? enemyMemberTags : [])
      .map((t) => normalizeTag(t))
      .filter(Boolean)
  );
  const inEnemyMembers = Boolean(normPlayerTag && normEnemyMembers.has(normPlayerTag));

  const recent30dHops = countClanHops(cleaned, 30);
  const totalHops = countClanHops(cleaned, null);

  let riskLevel = 'LOW';
  let score = 0;
  const reasons = [];

  if (blacklistHit) {
    riskLevel = 'HIGH';
    score += 75;
    const cat = blacklistHit.category || '黑名单记录';
    const detail = blacklistHit.reason ? `：${blacklistHit.reason}` : '';
    reasons.push(`命中本地黑名单（${cat}${detail}）`);
  }

  if (inEnemyMembers) {
    riskLevel = 'HIGH';
    score += 70;
    reasons.push(`该玩家当前位于敌方部落${normEnemyTag ? `（${normEnemyTag}）` : ''}成员名单中`);
  }

  if (matchedEnemyEvents.length > 0) {
    riskLevel = 'HIGH';
    const latestEnemy = matchedEnemyEvents[0];
    const isRecent14d = latestEnemy.daysAgo !== null && latestEnemy.daysAgo <= 14;
    if (isRecent14d) {
      score += 80;
      const daysText = latestEnemy.daysAgo < 1 ? '24 小时内' : `近 ${Math.ceil(latestEnemy.daysAgo)} 天内`;
      const actionText = latestEnemy.type === 'leave' ? '离开' : '出入';
      reasons.push(`疑似战前退部潜伏：${daysText}曾${actionText}敌方部落 ${normEnemyTag}`);
    } else {
      score += 60;
      reasons.push(`历史进退记录曾出现敌方部落 ${normEnemyTag}（共 ${matchedEnemyEvents.length} 条记录）`);
    }
  }

  const isVerifiedAlly = Boolean(
    allyHit && !blacklistHit && !inEnemyMembers && matchedEnemyEvents.length === 0
  );

  if (isVerifiedAlly) {
    riskLevel = 'LOW';
    score = 0;
    reasons.unshift(
      `已确认属于友盟兄弟部落「${allyHit.clanName || allyHit.clanTag}」（${allyHit.roleLabel || '成员'}），非敌方间谍`
    );
  } else if (recent30dHops >= 4) {
    if (riskLevel === 'LOW') {
      riskLevel = 'MEDIUM';
    }
    score += 35;
    reasons.push(`近 30 天频繁跳槽 ${recent30dHops} 次，建议核查进退动机`);
  }

  if (reasons.length === 0) {
    if (cleaned.length === 0) {
      reasons.push('暂无公开进退历史，未命中敌方部落或本地黑名单');
    } else {
      reasons.push(`近 30 天跳槽 ${recent30dHops} 次，未发现敌方部落关联或黑名单记录`);
    }
  }

  score = Math.min(100, Math.max(0, score));
  const riskLabel = isVerifiedAlly
    ? '友盟自己人'
    : riskLevel === 'HIGH'
      ? '高风险 · 疑似间谍'
      : riskLevel === 'MEDIUM'
        ? '中风险 · 需人工核查'
        : '低风险 · 轨迹正常';

  return {
    playerTag: normPlayerTag,
    playerName,
    latestTh,
    riskLevel,
    riskLabel,
    score,
    reasons,
    matchedEnemyEvents,
    blacklistHit,
    allyHit,
    recent30dHops,
    totalHops,
    timeline: cleaned.slice(0, 25)
  };
}

/**
 * 判断某场部落战中自家处于 clan 还是 opponent 侧。
 */
function resolveWarSides(war, normOwnTag) {
  if (!war || typeof war !== 'object') return null;
  const clanTag = normalizeTag(war.clan?.tag || '');
  const oppTag = normalizeTag(war.opponent?.tag || '');

  if (normOwnTag) {
    if (clanTag === normOwnTag) {
      return { ownSide: war.clan, oppSide: war.opponent, side: 'clan' };
    }
    if (oppTag === normOwnTag) {
      return { ownSide: war.opponent, oppSide: war.clan, side: 'opponent' };
    }
    return null;
  }

  if (war.clan) {
    return { ownSide: war.clan, oppSide: war.opponent || {}, side: 'clan' };
  }
  return null;
}

/**
 * 聚合多场部落战战绩（自动兼容自家在 clan 或 opponent 侧，支持按普通战/CWL联赛切分与 18+ 专业攻防指标）。
 */
export function aggregateClanWars(wars = [], ownClanTag = '', options = {}) {
  const warList = extractItems(wars);
  const normOwnTag = normalizeTag(ownClanTag);
  const warType = options?.warType === 'regular' || options?.warType === 'cwl' ? options.warType : 'all';

  const normalizedInClanSet = new Set();
  if (options?.inClanSet instanceof Set) {
    for (const tag of options.inClanSet) {
      const n = normalizeTag(tag);
      if (n) normalizedInClanSet.add(n);
    }
  } else if (Array.isArray(options?.inClanSet)) {
    for (const tag of options.inClanSet) {
      const n = normalizeTag(tag);
      if (n) normalizedInClanSet.add(n);
    }
  }
  const hasRoster = normalizedInClanSet.size > 0;

  const normalizedJoinedAtMap = new Map();
  if (options?.joinedAtMap instanceof Map) {
    for (const [k, v] of options.joinedAtMap.entries()) {
      const n = normalizeTag(k);
      if (n && v) normalizedJoinedAtMap.set(n, String(v));
    }
  } else if (options?.joinedAtMap && typeof options.joinedAtMap === 'object') {
    for (const [k, v] of Object.entries(options.joinedAtMap)) {
      const n = normalizeTag(k);
      if (n && v) normalizedJoinedAtMap.set(n, String(v));
    }
  }

  let resolvedClanTag = normOwnTag;
  let resolvedClanName = '';
  const matchedEntries = [];

  for (const war of warList) {
    if (!war || typeof war !== 'object') continue;
    const cwlFlag = isCwlWar(war);
    if (warType === 'regular' && cwlFlag) continue;
    if (warType === 'cwl' && !cwlFlag) continue;

    const sides = resolveWarSides(war, resolvedClanTag);
    if (!sides || !sides.ownSide) continue;
    if (!resolvedClanTag && sides.ownSide.tag) {
      resolvedClanTag = normalizeTag(sides.ownSide.tag);
    }
    if (!resolvedClanName && sides.ownSide.name) {
      resolvedClanName = String(sides.ownSide.name).trim();
    }
    const startDate = parseCoCTime(war.warStartTime) || parseCoCTime(war.startTime);
    const endDate = parseCoCTime(war.endTime) || startDate || parseCoCTime(war.preparationStartTime);
    const seasonDate = startDate || endDate;
    matchedEntries.push({
      war,
      isCwl: cwlFlag,
      ownSide: sides.ownSide,
      oppSide: sides.oppSide || {},
      side: sides.side,
      endDate,
      seasonMonth: seasonDate ? formatYearMonth(seasonDate) : '',
      sortTs: endDate ? endDate.getTime() : 0
    });
  }

  // 按结束时间倒序（最新场次在前）
  matchedEntries.sort((a, b) => b.sortTs - a.sortTs);

  // 确定最新周期窗口（CWL 取最新一场的 YYYY-MM，普通战/全部取最近 5 场）
  const latestSeasonMonth =
    warType === 'cwl'
      ? (matchedEntries.find((e) => e.seasonMonth)?.seasonMonth || '')
      : '';
  const latestEntrySet = new Set();
  if (warType === 'cwl') {
    if (latestSeasonMonth) {
      for (const entry of matchedEntries) {
        if (entry.seasonMonth === latestSeasonMonth) {
          latestEntrySet.add(entry);
        }
      }
    } else {
      for (const entry of matchedEntries.slice(0, 7)) {
        latestEntrySet.add(entry);
      }
    }
  } else {
    for (const entry of matchedEntries.slice(0, 5)) {
      latestEntrySet.add(entry);
    }
  }

  let wins = 0;
  let losses = 0;
  let ties = 0;
  let sumStars = 0;
  let sumDestruction = 0;
  const warCards = [];
  const memberMap = new Map();

  for (const entry of matchedEntries) {
    const { war, isCwl: cwlFlag, ownSide, oppSide, side, endDate, seasonMonth } = entry;
    const ownStars = Number(ownSide.stars) || 0;
    const oppStars = Number(oppSide.stars) || 0;
    const ownDest = Number(ownSide.destructionPercentage) || 0;
    const oppDest = Number(oppSide.destructionPercentage) || 0;
    const state = String(war.state || 'warEnded');
    const isEnded = state === 'warEnded' || state === 'ended' || !war.state;
    const attacksPerMember = cwlFlag ? 1 : (Number(war.attacksPerMember) || 2);
    const inLatestWindow = latestEntrySet.has(entry);

    let result = 'ongoing';
    let resultLabel = '进行中';
    if (isEnded) {
      if (ownStars > oppStars || (ownStars === oppStars && ownDest > oppDest + 1e-6)) {
        result = 'win';
        resultLabel = '胜';
        wins += 1;
      } else if (ownStars < oppStars || (ownStars === oppStars && oppDest > ownDest + 1e-6)) {
        result = 'loss';
        resultLabel = '负';
        losses += 1;
      } else {
        result = 'tie';
        resultLabel = '平';
        ties += 1;
      }
    }

    sumStars += ownStars;
    sumDestruction += ownDest;

    warCards.push({
      state,
      isCwl: cwlFlag,
      seasonMonth,
      teamSize: Number(war.teamSize) || (Array.isArray(ownSide.members) ? ownSide.members.length : 0),
      attacksPerMember,
      endTime: war.endTime || war.warStartTime || war.startTime || '',
      dateText: endDate ? formatDateShort(endDate) : '',
      result,
      resultLabel,
      side,
      ownTag: normalizeTag(ownSide.tag || ''),
      ownName: String(ownSide.name || resolvedClanName || '').trim(),
      ownStars,
      ownDestruction: round2(ownDest),
      ownAttacks: Number(ownSide.attacks) || 0,
      opponentTag: normalizeTag(oppSide.tag || ''),
      opponentName: String(oppSide.name || '未知对手').trim(),
      opponentStars: oppStars,
      opponentDestruction: round2(oppDest),
      opponentAttacks: Number(oppSide.attacks) || 0,
      rawWar: war
    });

    const membersArr = Array.isArray(ownSide.members) ? ownSide.members : [];
    for (const m of membersArr) {
      if (!m || typeof m !== 'object') continue;
      const mTag = normalizeTag(m.tag || '');
      const mName = String(m.name || '').trim();
      const key = mTag || mName;
      if (!key) continue;

      if (!memberMap.has(key)) {
        memberMap.set(key, {
          tag: mTag,
          name: mName || mTag,
          th: Number(m.townhallLevel || m.townHallLevel) || 0,
          latestRounds: 0,
          warsParticipated: 0,
          expectedAttacks: 0,
          actualAttacks: 0,
          pendingAttacks: 0,
          totalStars: 0,
          totalDestruction: 0,
          triples: 0,
          twoStars: 0,
          oneStars: 0,
          zeroStars: 0,
          defenseWars: 0,
          totalDefenseStars: 0
        });
      }
      const agg = memberMap.get(key);
      if (mName && (!agg.name || agg.name === agg.tag)) {
        agg.name = mName;
      }
      const mTh = Number(m.townhallLevel || m.townHallLevel) || 0;
      if (mTh > agg.th) agg.th = mTh;

      agg.warsParticipated += 1;
      agg.defenseWars += 1;
      if (inLatestWindow) {
        agg.latestRounds += 1;
      }

      const bestDefStars = Number(m.bestOpponentAttack?.stars ?? 0) || 0;
      agg.totalDefenseStars += bestDefStars;

      const attacks = Array.isArray(m.attacks) ? m.attacks : [];
      let validAttackCount = 0;
      for (const atk of attacks) {
        if (!atk || typeof atk !== 'object') continue;
        const stars = Number(atk.stars) || 0;
        const dest = Number(atk.destructionPercentage) || 0;
        validAttackCount += 1;
        agg.actualAttacks += 1;
        agg.totalStars += stars;
        agg.totalDestruction += dest;
        if (stars >= 3) agg.triples += 1;
        else if (stars === 2) agg.twoStars += 1;
        else if (stars === 1) agg.oneStars += 1;
        else agg.zeroStars += 1;
      }

      if (isEnded) {
        agg.expectedAttacks += attacksPerMember;
      } else if (state === 'inWar') {
        agg.expectedAttacks += validAttackCount;
        agg.pendingAttacks += Math.max(0, attacksPerMember - validAttackCount);
      }
    }
  }

  const warCount = matchedEntries.length;
  const endedCount = wins + losses + ties;
  const winRate = endedCount > 0 ? round1((wins / endedCount) * 100) : 0;

  // 计算当前连胜场次（若最近一场为负/平则为 0）
  let streak = 0;
  const endedCards = warCards.filter((c) => c.result !== 'ongoing');
  if (endedCards.length > 0 && endedCards[0].result === 'win') {
    for (const c of endedCards) {
      if (c.result === 'win') streak += 1;
      else break;
    }
  }

  const members = Array.from(memberMap.values()).map((agg) => {
    const missedAttacks = Math.max(0, agg.expectedAttacks - agg.actualAttacks);
    const tripleRate = agg.actualAttacks > 0 ? round1((agg.triples / agg.actualAttacks) * 100) : 0;
    const twoStarRate = agg.actualAttacks > 0 ? round1((agg.twoStars / agg.actualAttacks) * 100) : 0;
    const oneStarRate = agg.actualAttacks > 0 ? round1((agg.oneStars / agg.actualAttacks) * 100) : 0;
    const zeroStarRate = agg.actualAttacks > 0 ? round1((agg.zeroStars / agg.actualAttacks) * 100) : 0;
    const avgStars = agg.actualAttacks > 0 ? round2(agg.totalStars / agg.actualAttacks) : 0;
    const trueAvgStars = agg.expectedAttacks > 0 ? round2(agg.totalStars / agg.expectedAttacks) : 0;
    const avgDefenseStars = agg.warsParticipated > 0 ? round2(agg.totalDefenseStars / agg.warsParticipated) : 0;
    const netStarDiff = round2(trueAvgStars - avgDefenseStars);
    const avgDestruction = agg.actualAttacks > 0 ? round2(agg.totalDestruction / agg.actualAttacks) : 0;
    const inClan = hasRoster ? Boolean(agg.tag && normalizedInClanSet.has(agg.tag)) : null;
    const joinedAt = agg.tag ? (normalizedJoinedAtMap.get(agg.tag) || '') : '';

    const noteParts = [];
    if (missedAttacks > 0) noteParts.push(`漏${missedAttacks}刀`);
    if (hasRoster && !inClan) noteParts.push('已离部');

    return {
      clanTag: resolvedClanTag,
      tag: agg.tag,
      name: agg.name,
      th: agg.th,
      inClan,
      joinedAt,
      latestRounds: agg.latestRounds,
      warsParticipated: agg.warsParticipated,
      expectedAttacks: agg.expectedAttacks,
      actualAttacks: agg.actualAttacks,
      pendingAttacks: agg.pendingAttacks,
      missedAttacks,
      totalStars: agg.totalStars,
      triples: agg.triples,
      tripleRate,
      twoStars: agg.twoStars,
      twoStarRate,
      oneStars: agg.oneStars,
      oneStarRate,
      zeroStars: agg.zeroStars,
      zeroStarRate,
      avgStars,
      trueAvgStars,
      defenseWars: agg.defenseWars,
      totalDefenseStars: agg.totalDefenseStars,
      avgDefenseStars,
      netStarDiff,
      avgDestruction,
      note: noteParts.join(' / ')
    };
  });

  // 默认按真实平均星降序、三星率降序、漏刀升序、平均星降序排列
  members.sort((a, b) => {
    if (b.trueAvgStars !== a.trueAvgStars) return b.trueAvgStars - a.trueAvgStars;
    if (b.tripleRate !== a.tripleRate) return b.tripleRate - a.tripleRate;
    if (a.missedAttacks !== b.missedAttacks) return a.missedAttacks - b.missedAttacks;
    if (b.avgStars !== a.avgStars) return b.avgStars - a.avgStars;
    return b.actualAttacks - a.actualAttacks;
  });

  return {
    warType,
    latestSeasonMonth,
    clanName: resolvedClanName,
    clanTag: resolvedClanTag,
    warCount,
    wins,
    losses,
    ties,
    winRate,
    streak,
    avgStars: warCount > 0 ? round1(sumStars / warCount) : 0,
    avgDestruction: warCount > 0 ? round1(sumDestruction / warCount) : 0,
    warCards,
    members
  };
}

/**
 * 构建完整部落战 + CWL 联赛多维分析总报表（彻底分离普通部落战与联赛轮次）。
 */
export function buildClanWarReport({
  wars = [],
  ownClanTag = '',
  memberJoins = null,
  records = null,
  cwlSeasons = []
} = {}) {
  const allWars = extractItems(wars);
  const joinItems = extractItems(memberJoins);
  const seasonItems = extractItems(cwlSeasons);

  const inClanSet = new Set();
  const joinedAtMap = new Map();
  const joinInfoMap = new Map();

  for (const item of joinItems) {
    if (!item || typeof item !== 'object') continue;
    const tag = normalizeTag(item.playerTag || item.tag || item.player_tag || '');
    if (!tag) continue;
    inClanSet.add(tag);

    const rawJoined = item.joinedAt || item.joined_at || item.time || item.firstSeen || '';
    const parsedJoined = parseCoCTime(rawJoined);
    const joinedDate = parsedJoined ? formatDateShort(parsedJoined) : String(rawJoined || '').trim();
    if (joinedDate) {
      joinedAtMap.set(tag, joinedDate);
    }

    joinInfoMap.set(tag, {
      tag,
      name: String(item.name || item.playerName || item.player_name || tag).trim(),
      th: Number(item.townHallLevel || item.townhallLevel || item.th) || 0,
      role: String(item.role || '').trim(),
      joinedAt: joinedDate
    });
  }

  const regularWars = allWars.filter((w) => !isCwlWar(w));
  const cwlWars = allWars.filter((w) => isCwlWar(w));

  const regular = aggregateClanWars(regularWars, ownClanTag, {
    warType: 'regular',
    inClanSet,
    joinedAtMap
  });
  const cwl = aggregateClanWars(cwlWars, ownClanTag, {
    warType: 'cwl',
    inClanSet,
    joinedAtMap
  });

  const normOwn =
    normalizeTag(ownClanTag) ||
    regular.clanTag ||
    cwl.clanTag ||
    normalizeTag(memberJoins?.clanTag || memberJoins?.clan_tag || '');
  const clanName =
    regular.clanName ||
    cwl.clanName ||
    String(memberJoins?.clanName || memberJoins?.clan_name || '').trim() ||
    '';

  const regByKey = new Map();
  for (const m of regular.members) {
    regByKey.set(m.tag || m.name, m);
  }
  const cwlByKey = new Map();
  for (const m of cwl.members) {
    cwlByKey.set(m.tag || m.name, m);
  }

  const allKeys = new Set([
    ...regByKey.keys(),
    ...cwlByKey.keys(),
    ...joinInfoMap.keys()
  ]);

  const hasLiveRoster = inClanSet.size > 0;

  const combined = Array.from(allKeys).map((key) => {
    const reg = regByKey.get(key) || null;
    const league = cwlByKey.get(key) || null;
    const joinInfo = joinInfoMap.get(key) || null;

    const tag = reg?.tag || league?.tag || joinInfo?.tag || '';
    const name =
      (joinInfo?.name && joinInfo.name !== tag ? joinInfo.name : '') ||
      (reg?.name && reg.name !== tag ? reg.name : '') ||
      (league?.name && league.name !== tag ? league.name : '') ||
      tag ||
      key;
    const th = Math.max(reg?.th || 0, league?.th || 0, joinInfo?.th || 0);
    const inClan = hasLiveRoster ? Boolean(tag && inClanSet.has(tag)) : null;
    const joinedAt = (tag && joinedAtMap.get(tag)) || joinInfo?.joinedAt || '';

    const regWars = reg?.warsParticipated || 0;
    const regAttacks = reg?.actualAttacks || 0;
    const regMissed = reg?.missedAttacks || 0;
    const regTripleRate = reg?.tripleRate || 0;
    const regTrueAvgStars = reg?.trueAvgStars || 0;
    const regNetDiff = reg?.netStarDiff || 0;

    const cwlWarsCount = league?.warsParticipated || 0;
    const cwlLatestRounds = league?.latestRounds || 0;
    const cwlAttacks = league?.actualAttacks || 0;
    const cwlMissed = league?.missedAttacks || 0;
    const cwlTripleRate = league?.tripleRate || 0;
    const cwlTrueAvgStars = league?.trueAvgStars || 0;
    const cwlNetDiff = league?.netStarDiff || 0;

    const totalWars = regWars + cwlWarsCount;
    const totalExpected = (reg?.expectedAttacks || 0) + (league?.expectedAttacks || 0);
    const totalStars = (reg?.totalStars || 0) + (league?.totalStars || 0);
    const totalDefStars = (reg?.totalDefenseStars || 0) + (league?.totalDefenseStars || 0);

    const overallTrueAvgStars = totalExpected > 0 ? round2(totalStars / totalExpected) : 0;
    const overallAvgDefense = totalWars > 0 ? round2(totalDefStars / totalWars) : 0;
    const overallNetDiff = totalWars > 0 ? round2(overallTrueAvgStars - overallAvgDefense) : 0;

    return {
      clanTag: normOwn,
      tag,
      name,
      th,
      inClan,
      joinedAt,
      regWars,
      regAttacks,
      regMissed,
      regTripleRate,
      regTrueAvgStars,
      regNetDiff,
      cwlWars: cwlWarsCount,
      cwlLatestRounds,
      cwlAttacks,
      cwlMissed,
      cwlTripleRate,
      cwlTrueAvgStars,
      cwlNetDiff,
      totalWars,
      overallTrueAvgStars,
      overallNetDiff
    };
  });

  combined.sort((a, b) => {
    const aHas = a.totalWars > 0 ? 1 : 0;
    const bHas = b.totalWars > 0 ? 1 : 0;
    if (bHas !== aHas) return bHas - aHas;
    if (b.overallTrueAvgStars !== a.overallTrueAvgStars) return b.overallTrueAvgStars - a.overallTrueAvgStars;
    if (b.totalWars !== a.totalWars) return b.totalWars - a.totalWars;
    if (b.overallNetDiff !== a.overallNetDiff) return b.overallNetDiff - a.overallNetDiff;
    return b.th - a.th;
  });

  const combinedByKey = new Map();
  for (const row of combined) {
    combinedByKey.set(row.tag || row.name, row);
  }

  let currentRoster = [];
  if (hasLiveRoster) {
    currentRoster = Array.from(joinInfoMap.values()).map((info) => {
      const comb = combinedByKey.get(info.tag);
      return {
        clanTag: normOwn,
        tag: info.tag,
        name: comb?.name || info.name,
        th: Math.max(info.th, comb?.th || 0),
        role: info.role,
        inClan: true,
        joinedAt: info.joinedAt,
        regWars: comb?.regWars || 0,
        regAttacks: comb?.regAttacks || 0,
        regMissed: comb?.regMissed || 0,
        regTripleRate: comb?.regTripleRate || 0,
        regTrueAvgStars: comb?.regTrueAvgStars || 0,
        cwlWars: comb?.cwlWars || 0,
        cwlLatestRounds: comb?.cwlLatestRounds || 0,
        cwlAttacks: comb?.cwlAttacks || 0,
        cwlMissed: comb?.cwlMissed || 0,
        cwlTripleRate: comb?.cwlTripleRate || 0,
        cwlTrueAvgStars: comb?.cwlTrueAvgStars || 0,
        totalWars: comb?.totalWars || 0,
        overallTrueAvgStars: comb?.overallTrueAvgStars || 0,
        overallNetDiff: comb?.overallNetDiff || 0
      };
    });
  } else {
    // 回退：取最近一场战争的自家参战成员
    const latestCard = [...regular.warCards, ...cwl.warCards]
      .sort((a, b) => {
        const ta = parseCoCTime(a.endTime)?.getTime() || 0;
        const tb = parseCoCTime(b.endTime)?.getTime() || 0;
        return tb - ta;
      })[0];
    if (latestCard?.rawWar) {
      const sides = resolveWarSides(latestCard.rawWar, normOwn);
      const latestMembers = Array.isArray(sides?.ownSide?.members) ? sides.ownSide.members : [];
      currentRoster = latestMembers
        .filter((m) => m && typeof m === 'object')
        .map((m) => {
          const mTag = normalizeTag(m.tag || '');
          const mName = String(m.name || mTag).trim();
          const comb = combinedByKey.get(mTag || mName);
          return {
            clanTag: normOwn,
            tag: mTag,
            name: comb?.name || mName,
            th: Math.max(Number(m.townhallLevel || m.townHallLevel) || 0, comb?.th || 0),
            role: '',
            inClan: null,
            joinedAt: '',
            regWars: comb?.regWars || 0,
            regAttacks: comb?.regAttacks || 0,
            regMissed: comb?.regMissed || 0,
            regTripleRate: comb?.regTripleRate || 0,
            regTrueAvgStars: comb?.regTrueAvgStars || 0,
            cwlWars: comb?.cwlWars || 0,
            cwlLatestRounds: comb?.cwlLatestRounds || 0,
            cwlAttacks: comb?.cwlAttacks || 0,
            cwlMissed: comb?.cwlMissed || 0,
            cwlTripleRate: comb?.cwlTripleRate || 0,
            cwlTrueAvgStars: comb?.cwlTrueAvgStars || 0,
            totalWars: comb?.totalWars || 0,
            overallTrueAvgStars: comb?.overallTrueAvgStars || 0,
            overallNetDiff: comb?.overallNetDiff || 0
          };
        });
    }
  }

  currentRoster.sort((a, b) => {
    if (b.th !== a.th) return b.th - a.th;
    if (b.overallTrueAvgStars !== a.overallTrueAvgStars) return b.overallTrueAvgStars - a.overallTrueAvgStars;
    return b.totalWars - a.totalWars;
  });

  return {
    clanTag: normOwn,
    clanName,
    generatedAt: new Date().toISOString(),
    totalFetched: allWars.length,
    hasLiveRoster,
    currentMemberCount: currentRoster.length,
    records: records || null,
    cwlSeasons: seasonItems,
    regular,
    cwl,
    combined,
    currentRoster
  };
}

export const SHARE_FOOTER_LINE = '数据生成：首领助手';

/**
 * 为一键复制发群文案统一追加清爽小尾巴（仅「数据生成：首领助手」，不带任何括号文案）。
 * 边界规则：空/纯空白文本返回空串；清理末尾旧括号尾巴并精确按独立末行去重。
 */
export function appendShareFooter(text) {
  if (typeof text !== 'string') return '';
  const trimmedEnd = text.replace(/\s+$/, '');
  if (!trimmedEnd.trim()) return '';
  const lines = trimmedEnd.split(/\r?\n/);
  // 剥离末尾所有已有的「数据生成：首领助手」或历史带括号变体行
  while (lines.length > 0 && /^数据生成：首领助手(?:\s*[（(][^）)\r\n]*[）)])?\s*$/.test((lines[lines.length - 1] || '').trim())) {
    lines.pop();
  }
  const body = lines.join('\n').replace(/\s+$/, '');
  if (!body.trim()) return SHARE_FOOTER_LINE;
  return `${body}\n${SHARE_FOOTER_LINE}`;
}

/**
 * 生成部落战漏刀催刀榜或三星红榜群播报文案。
 */
export function formatWarReportText(summary, mode = 'missed') {
  if (!summary || !summary.warCount) {
    return appendShareFooter('暂无可用部落战数据，请先拉取部落近期战绩。');
  }

  const titlePrefix = summary.clanName ? `${summary.clanName} ` : '';
  const recordLine = `近 ${summary.warCount} 场战绩：${summary.wins} 胜 ${summary.losses} 负 ${summary.ties} 平（胜率 ${summary.winRate}%，场均 ${summary.avgStars} 星 / ${summary.avgDestruction}%）`;
  const members = Array.isArray(summary.members) ? summary.members : [];

  if (mode === 'mvp') {
    const active = members
      .filter((m) => m.actualAttacks > 0)
      .sort((a, b) => {
        if (b.tripleRate !== a.tripleRate) return b.tripleRate - a.tripleRate;
        if (b.triples !== a.triples) return b.triples - a.triples;
        return b.avgStars - a.avgStars;
      })
      .slice(0, 10);

    const lines = [
      `【${titlePrefix}部落战三星红榜】`,
      recordLine,
      ''
    ];
    if (active.length === 0) {
      lines.push('暂无有效出刀记录。');
    } else {
      active.forEach((m, idx) => {
        const thText = m.th ? `TH${m.th}` : 'TH?';
        lines.push(
          `${idx + 1}. ${m.name}（${thText}）：三星率 ${m.tripleRate}%（${m.triples}/${m.actualAttacks} 刀三星，场均 ${m.avgStars} 星）`
        );
      });
    }
    lines.push('', '感谢各位主力稳定发挥，继续保持满勤三星！');
    return appendShareFooter(lines.join('\n'));
  }

  // 默认 mode === 'missed'
  const missedList = members
    .filter((m) => m.missedAttacks > 0)
    .sort((a, b) => {
      if (b.missedAttacks !== a.missedAttacks) return b.missedAttacks - a.missedAttacks;
      return a.actualAttacks - b.actualAttacks;
    });

  const lines = [
    `【${titlePrefix}部落战漏刀复盘提醒】`,
    recordLine,
    ''
  ];

  if (missedList.length === 0) {
    lines.push('近几场全员出刀满勤，零漏刀，表现非常棒！');
  } else {
    lines.push(`以下 ${missedList.length} 位成员存在漏刀记录，请留意挂红/及时出刀：`);
    missedList.forEach((m, idx) => {
      const thText = m.th ? `TH${m.th}` : 'TH?';
      lines.push(
        `${idx + 1}. ${m.name}（${thText}）：漏 ${m.missedAttacks} 刀（已出 ${m.actualAttacks}/${m.expectedAttacks} 刀，参战 ${m.warsParticipated} 场）`
      );
    });
    lines.push('', '如近期不方便参战请提前挂红牌，避免影响全队节奏。');
  }
  return appendShareFooter(lines.join('\n'));
}

/**
 * 招人背调：分析应聘玩家的部落战历史出刀质量与进退稳定性。
 */
export function analyzePlayerWarProfile(warHits = [], joinLeave = [], now = new Date()) {
  const hitsItems = extractItems(warHits);
  const jlItems = extractItems(joinLeave);
  const nowDate = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();

  const cleanedJl = normalizeJoinLeaveEvents(jlItems, { nowDate });
  const recent30dHops = countClanHops(cleanedJl, 30);

  let playerName = '';
  let latestTh = 0;

  const flatAttacks = [];
  for (const item of hitsItems) {
    if (!item || typeof item !== 'object') continue;
    const memberData = item.member_data || {};
    const warData = item.war_data || {};

    if (!playerName && memberData.name) playerName = String(memberData.name).trim();
    const mTh = Number(memberData.townhallLevel) || 0;
    if (mTh > latestTh) latestTh = mTh;

    const endDate = parseCoCTime(warData.endTime) || parseCoCTime(warData.startTime);
    const ts = endDate ? endDate.getTime() : 0;
    const attacks = Array.isArray(item.attacks) ? item.attacks : [];

    for (const atk of attacks) {
      if (!atk || typeof atk !== 'object') continue;
      const defender = atk.defender || {};
      flatAttacks.push({
        timestamp: ts,
        endTime: warData.endTime || '',
        dateText: endDate ? formatDateShort(endDate) : '',
        stars: Number(atk.stars) || 0,
        destructionPercentage: round1(Number(atk.destructionPercentage) || 0),
        duration: Number(atk.duration) || 0,
        fresh: Boolean(atk.fresh),
        attackerTh: mTh,
        defenderName: String(defender.name || '').trim(),
        defenderTag: normalizeTag(atk.defenderTag || defender.tag || ''),
        defenderTh: Number(defender.townhallLevel) || 0,
        defenderPos: Number(defender.mapPosition) || 0,
        clanName: String(warData.clan?.name || '').trim(),
        opponentName: String(warData.opponent?.name || '').trim()
      });
    }
  }

  if (!playerName) {
    const firstWithName = cleanedJl.find((e) => e.name);
    if (firstWithName) playerName = firstWithName.name;
  }
  if (!latestTh) {
    const firstWithTh = cleanedJl.find((e) => e.th > 0);
    if (firstWithTh) latestTh = firstWithTh.th;
  }

  flatAttacks.sort((a, b) => b.timestamp - a.timestamp);

  const totalAttacks = flatAttacks.length;
  let sumStars = 0;
  let sumDest = 0;
  let triples = 0;
  let twoStars = 0;
  let oneOrZero = 0;
  let hardHits = 0;

  for (const atk of flatAttacks) {
    sumStars += atk.stars;
    sumDest += atk.destructionPercentage;
    if (atk.stars === 3) triples += 1;
    else if (atk.stars === 2) twoStars += 1;
    else oneOrZero += 1;

    if (atk.attackerTh > 0 && atk.defenderTh >= atk.attackerTh) {
      hardHits += 1;
    }
  }

  const avgStars = totalAttacks > 0 ? round2(sumStars / totalAttacks) : 0;
  const avgDestruction = totalAttacks > 0 ? round1(sumDest / totalAttacks) : 0;
  const tripleRate = totalAttacks > 0 ? round1((triples / totalAttacks) * 100) : 0;
  const twoStarRate = totalAttacks > 0 ? round1((twoStars / totalAttacks) * 100) : 0;
  const oneOrZeroRate = totalAttacks > 0 ? round1((oneOrZero / totalAttacks) * 100) : 0;

  const tags = [];
  if (totalAttacks === 0) {
    tags.push('暂无公开战绩');
  } else {
    if (tripleRate >= 65 && totalAttacks >= 4) tags.push('三星主力');
    else if (tripleRate >= 45 && totalAttacks >= 4) tags.push('输出稳定');
    else if (totalAttacks < 4) tags.push('样本较少');

    if (oneOrZeroRate >= 25 && totalAttacks >= 4) tags.push('黑三偏高');
    if (avgDestruction >= 90) tags.push('高摧毁率');
    if (totalAttacks >= 4 && hardHits / totalAttacks >= 0.6) tags.push('常打同/高本');
  }

  if (recent30dHops >= 4) {
    tags.push('频繁跳槽预警');
  } else if (cleanedJl.length > 0 && recent30dHops <= 1) {
    tags.push('留存稳定');
  }

  let verdict = '建议试训：可先观察科技配置并试打一场部落战。';
  if (recent30dHops >= 4) {
    verdict = `谨慎录用：近 30 天跳槽 ${recent30dHops} 次，稳定性偏弱，建议先沟通清楚。`;
  } else if (totalAttacks === 0) {
    verdict = '暂无公开部落战出刀数据，建议游戏内查看科技与历史战星后再决定。';
  } else if (tripleRate >= 60 && oneOrZeroRate <= 15 && totalAttacks >= 4) {
    verdict = `强烈推荐：近 ${totalAttacks} 刀三星率 ${tripleRate}%，场均 ${avgStars} 星，具备主力水准。`;
  } else if (oneOrZeroRate >= 30 && totalAttacks >= 4) {
    verdict = `暂缓主力：近 ${totalAttacks} 刀一星/零星占比 ${oneOrZeroRate}%，失误率偏高。`;
  } else if (tripleRate >= 40) {
    verdict = `可以录用：近 ${totalAttacks} 刀三星率 ${tripleRate}%，场均 ${avgStars} 星，整体达标。`;
  }

  return {
    playerName,
    latestTh,
    totalAttacks,
    avgStars,
    avgDestruction,
    tripleRate,
    twoStarRate,
    oneOrZeroRate,
    recent30dHops,
    verdict,
    tags,
    recentHits: flatAttacks.slice(0, 15)
  };
}

/**
 * 汇总 CWL 历届战绩并基于实时 groupData（如有）计算额外奖章推荐名单。
 */
export function calculateCwlBonus(seasons = [], groupData = null, bonusCount = 6, ownClanTag = '') {
  const seasonItems = extractItems(seasons);
  const safeBonusCount = Math.max(1, Number(bonusCount) || 6);

  const seasonsSummary = seasonItems
    .filter((s) => s && typeof s === 'object')
    .map((s) => ({
      season: String(s.season || ''),
      state: String(s.state || ''),
      warSize: Number(s.warSize) || 0,
      leagueName: String(s.warLeague?.name || s.leagueName || '未知联赛'),
      rank: s.rank !== undefined && s.rank !== null ? Number(s.rank) : null,
      stars: Number(s.stars) || 0,
      destruction: round2(Number(s.destruction) || 0),
      rounds: {
        won: Number(s.rounds?.won) || 0,
        tied: Number(s.rounds?.tied) || 0,
        lost: Number(s.rounds?.lost) || 0
      }
    }))
    .sort((a, b) => b.season.localeCompare(a.season));

  const latest = seasonsSummary[0] || null;

  const hasLiveGroup = Boolean(
    groupData &&
      typeof groupData === 'object' &&
      (Array.isArray(groupData.wars) ||
        Array.isArray(groupData.clans) ||
        Array.isArray(groupData.members))
  );

  let recommendedList = [];
  if (hasLiveGroup) {
    const memberMap = new Map();
    const targetTag = normalizeTag(ownClanTag || groupData?.clanTag || groupData?.clan?.tag || '');

    const ensureMember = (m) => {
      const tag = normalizeTag(m.tag || '');
      const name = String(m.name || '').trim();
      const key = tag || name;
      if (!key) return null;
      if (!memberMap.has(key)) {
        memberMap.set(key, {
          tag,
          name: name || tag,
          th: Number(m.townHallLevel || m.townhallLevel || m.th) || 0,
          warsParticipated: 0,
          attacksUsed: 0,
          missedAttacks: 0,
          stars: 0,
          destruction: 0,
          triples: 0
        });
      }
      const agg = memberMap.get(key);
      if (name && (!agg.name || agg.name === agg.tag)) agg.name = name;
      const th = Number(m.townHallLevel || m.townhallLevel || m.th) || 0;
      if (th > agg.th) agg.th = th;
      return agg;
    };

    if (Array.isArray(groupData.wars) && groupData.wars.length > 0) {
      for (const war of groupData.wars) {
        const sides = resolveWarSides(war, targetTag);
        if (!sides || !sides.ownSide) continue;
        const expected = Number(war.attacksPerMember) || 1;
        const isWarEnded = war.state === 'warEnded' || war.state === 'ended';
        for (const m of sides.ownSide.members || []) {
          const agg = ensureMember(m);
          if (!agg) continue;
          agg.warsParticipated += 1;
          const attacks = Array.isArray(m.attacks) ? m.attacks : [];
          agg.attacksUsed += attacks.length;
          if (isWarEnded) {
            agg.missedAttacks += Math.max(0, expected - attacks.length);
          }
          for (const atk of attacks) {
            const st = Number(atk.stars) || 0;
            agg.stars += st;
            agg.destruction += Number(atk.destructionPercentage) || 0;
            if (st === 3) agg.triples += 1;
          }
        }
      }
    } else if (Array.isArray(groupData.clans) && Array.isArray(groupData.rounds)) {
      const matchedClan = targetTag
        ? groupData.clans.find((c) => normalizeTag(c?.tag || '') === targetTag) || null
        : null;
      if (matchedClan) {
        const analyzed = analyzeCwlGroupArchive(groupData, targetTag, latest);
        for (const s of analyzed?.substitutions || []) {
          const agg = ensureMember(s);
          if (!agg) continue;
          agg.warsParticipated = Number(s.roundsPlayed) || 0;
          agg.attacksUsed = Number(s.attacksUsed) || 0;
          agg.missedAttacks = Math.max(0, Number(s.missedAttacks) || 0);
          agg.stars = Number(s.totalStars) || 0;
          agg.destruction = Number(s.totalDestruction) || 0;
          agg.triples = Number(s.triples) || 0;
        }
      }
    } else if (Array.isArray(groupData.members) && groupData.members.length > 0) {
      for (const m of groupData.members) {
        const agg = ensureMember(m);
        if (!agg) continue;
        agg.warsParticipated = Number(m.warsParticipated || m.rounds || m.attacksUsed) || 0;
        agg.attacksUsed = Number(m.attacksUsed || m.attacks) || 0;
        agg.missedAttacks = Math.max(0, Number(m.missedAttacks) || 0);
        agg.stars = Number(m.stars) || 0;
        agg.destruction = Number(m.destruction || m.destructionPercentage) || 0;
        agg.triples = Number(m.triples) || 0;
      }
    } else if (Array.isArray(groupData.clans) && groupData.clans.length > 0) {
      const targetClan = targetTag
        ? groupData.clans.find((c) => normalizeTag(c?.tag || '') === targetTag) || null
        : null;
      for (const m of targetClan?.members || []) {
        ensureMember(m);
      }
    }

    const ranked = Array.from(memberMap.values()).sort((a, b) => {
      // 满勤无漏刀优先
      const aFull = a.attacksUsed > 0 && a.missedAttacks === 0 ? 1 : 0;
      const bFull = b.attacksUsed > 0 && b.missedAttacks === 0 ? 1 : 0;
      if (bFull !== aFull) return bFull - aFull;
      if (a.missedAttacks !== b.missedAttacks) return a.missedAttacks - b.missedAttacks;
      if (b.stars !== a.stars) return b.stars - a.stars;
      if (b.destruction !== a.destruction) return b.destruction - a.destruction;
      return b.attacksUsed - a.attacksUsed;
    });

    recommendedList = ranked.slice(0, safeBonusCount).map((m, idx) => ({
      rank: idx + 1,
      tag: m.tag,
      name: m.name,
      th: m.th,
      warsParticipated: m.warsParticipated,
      attacksUsed: m.attacksUsed,
      missedAttacks: m.missedAttacks,
      stars: m.stars,
      destruction: round1(m.destruction),
      triples: m.triples,
      reason:
        m.attacksUsed > 0 && m.missedAttacks === 0
          ? `满勤 ${m.attacksUsed} 刀 · ${m.stars} 星`
          : m.missedAttacks > 0
            ? `出刀 ${m.attacksUsed} 刀（漏 ${m.missedAttacks} 刀）· ${m.stars} 星`
            : '联赛大名单成员（待出刀）'
    }));
  }

  return {
    hasLiveGroup,
    leagueName: String(groupData?.leagueName || groupData?.warLeague?.name || latest?.leagueName || '暂无联赛记录'),
    season: String(groupData?.season || latest?.season || ''),
    rank: latest?.rank ?? null,
    stars: latest?.stars ?? 0,
    destruction: latest?.destruction ?? 0,
    rounds: latest?.rounds || { won: 0, tied: 0, lost: 0 },
    ruleNote: hasLiveGroup
      ? `按「出刀满勤无漏刀 → 总星数 → 总摧毁率」自动推荐前 ${safeBonusCount} 名发放额外联赛奖章。`
      : '当前不在 CWL 联赛进行期，以下展示历届联赛战绩；发放额外奖章建议遵循「满勤无漏刀 → 总星数 → 总摧毁率」原则。',
    seasonsSummary,
    recommendedList
  };
}

/**
 * 从一场部落战数据中提取自家成员（按位号升序）生成初始排兵计划。
 */
export function buildWarPlanFromWar(warItem, ownClanTag = '') {
  if (!warItem || typeof warItem !== 'object') return [];
  const normOwn = normalizeTag(ownClanTag);
  const sides = resolveWarSides(warItem, normOwn) || (warItem.clan ? { ownSide: warItem.clan } : null);
  const members = Array.isArray(sides?.ownSide?.members) ? [...sides.ownSide.members] : [];
  if (members.length === 0) return [];

  members.sort((a, b) => (Number(a.mapPosition) || 999) - (Number(b.mapPosition) || 999));

  return members.map((m, idx) => {
    const pos = Number(m.mapPosition) || idx + 1;
    const memberTag = normalizeTag(m.tag || '');
    const tagSlug = memberTag ? memberTag.slice(1) : `m${idx + 1}`;
    return {
      id: `wp_${pos}_${tagSlug}`,
      pos,
      memberName: String(m.name || `成员${pos}`).trim(),
      memberTag,
      th: Number(m.townhallLevel) || 0,
      targetPos: String(pos),
      armyNote: '',
      tacticNote: '先打对位，稳三优先',
      status: 'pending'
    };
  });
}

/**
 * 将排兵备注列表格式化为群播报纯文本指令。
 */
export function formatWarPlanText(plans = [], clanName = '') {
  const list = Array.isArray(plans) ? [...plans] : [];
  if (list.length === 0) {
    return appendShareFooter('暂无排兵计划，可从最新部落战一键导入全员位号或手动添加。');
  }

  list.sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999));

  const statusMeta = (status) => {
    if (status === 'tripled' || status === 'done') return { icon: '✅', label: '已三星' };
    if (status === 'cleanup' || status === 'retry') return { icon: '🟠', label: '待补刀' };
    return { icon: '⏳', label: '待出刀' };
  };

  let tripled = 0;
  let cleanup = 0;
  let pending = 0;

  const title = clanName ? `【${clanName} 部落战排兵指令】` : '【部落战排兵指令】';
  const lines = [title, ''];

  for (const p of list) {
    const st = statusMeta(p.status);
    if (st.label === '已三星') tripled += 1;
    else if (st.label === '待补刀') cleanup += 1;
    else pending += 1;

    const posText = p.pos ? `${p.pos}号` : '-';
    const thText = p.th ? ` (TH${p.th})` : '';
    const targetText = p.targetPos ? `目标 ${p.targetPos}号` : '目标待定';
    const parts = [`${st.icon} [${st.label}] ${posText} ${p.memberName || '未命名'}${thText} → ${targetText}`];
    if (p.armyNote && String(p.armyNote).trim()) {
      parts.push(`配兵：${String(p.armyNote).trim()}`);
    }
    if (p.tacticNote && String(p.tacticNote).trim()) {
      parts.push(`备注：${String(p.tacticNote).trim()}`);
    }
    lines.push(parts.join(' | '));
  }

  lines.push('', `汇总：共 ${list.length} 人（✅已三星 ${tripled} / 🟠待补刀 ${cleanup} / ⏳待出刀 ${pending}）`);
  return appendShareFooter(lines.join('\n'));
}

/**
 * 智能解析批量粘贴的捐兵统计文本。
 * 支持：空格、Tab、中英文逗号、前置 #TAG，自动忽略空行与表头。
 */
export function parseDonationImportText(rawText = '') {
  if (typeof rawText !== 'string' || !rawText.trim()) return [];

  const lines = rawText.split(/\r?\n/);
  const results = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;

    let tag = '';
    let name = '';
    let donated = NaN;
    let received = NaN;
    let note = '';

    if (line.includes('\t') || line.includes(',') || line.includes('，')) {
      const sep = line.includes('\t') ? /\t+/ : /[,，]/;
      const cols = line.split(sep).map((c) => c.trim()).filter((c, idx, arr) => c !== '' || idx < arr.length - 1);
      if (cols.length < 3) continue;

      let cursor = 0;
      if (/^#[0-9a-zA-Z]{3,}$/.test(cols[0])) {
        tag = normalizeTag(cols[0]);
        cursor = 1;
      }
      if (cols.length - cursor < 3) continue;

      name = cols[cursor];
      const dStr = cols[cursor + 1].replace(/,/g, '');
      const rStr = cols[cursor + 2].replace(/,/g, '');
      if (!/^\d+$/.test(dStr) || !/^\d+$/.test(rStr)) continue;

      donated = Number(dStr);
      received = Number(rStr);
      note = cols.slice(cursor + 3).join(' ').trim();
    } else {
      let rest = line;
      const tagMatch = /^(#[0-9a-zA-Z]{3,})\s+(.+)$/.exec(rest);
      if (tagMatch) {
        tag = normalizeTag(tagMatch[1]);
        rest = tagMatch[2].trim();
      }

      const exactEnd = /^(.+)\s+(\d+)\s+(\d+)$/.exec(rest);
      if (exactEnd) {
        name = exactEnd[1].trim();
        donated = Number(exactEnd[2]);
        received = Number(exactEnd[3]);
      } else {
        const withNote = /^(.+)\s+(\d+)\s+(\d+)\s+([^\d].*)$/.exec(rest);
        if (!withNote) continue;
        name = withNote[1].trim();
        donated = Number(withNote[2]);
        received = Number(withNote[3]);
        note = withNote[4].trim();
      }
    }

    if (!name || Number.isNaN(donated) || Number.isNaN(received)) continue;
    // 过滤明显表头行（万一表头末尾带数字以外的情况已被正则挡掉，再兜底）
    if (/^(昵称|成员|玩家|name|player)$/i.test(name)) continue;

    const slug = tag ? tag.slice(1) : `r${results.length + 1}`;
    results.push({
      id: `don_${results.length + 1}_${slug}`,
      tag,
      name,
      donated: Math.max(0, Math.floor(donated)),
      received: Math.max(0, Math.floor(received)),
      note
    });
  }

  return results;
}

/**
 * 统计捐兵总额、捐收比、达标数与只收不捐预警（严格防除零）。
 */
export function analyzeDonations(records = [], minGoal = 500) {
  const list = Array.isArray(records) ? records : [];
  const goal = Math.max(0, Number(minGoal) || 0);

  let totalDonated = 0;
  let totalReceived = 0;
  let qualifiedCount = 0;
  let warningCount = 0;

  const rows = list
    .filter((r) => r && typeof r === 'object')
    .map((r, idx) => {
      const donated = Math.max(0, Number(r.donated) || 0);
      const received = Math.max(0, Number(r.received) || 0);
      totalDonated += donated;
      totalReceived += received;

      // 防除零：received === 0 时返回有限数值，并额外给出可读标签
      const ratio = received > 0 ? round2(donated / received) : (donated > 0 ? round2(donated) : 0);
      const ratioLabel = received === 0 ? (donated > 0 ? '纯捐无收' : '0.00') : ratio.toFixed(2);
      const qualified = donated >= goal;

      let status = 'low';
      let statusLabel = '偏低';
      if (qualified) {
        status = 'qualified';
        statusLabel = '达标';
        qualifiedCount += 1;
      } else if (
        (donated === 0 && received > 0) ||
        (received >= Math.max(200, goal * 0.5) && donated / received < 0.35)
      ) {
        status = 'warning';
        statusLabel = '只收不捐预警';
        warningCount += 1;
      }

      return {
        id: r.id || `don_${idx + 1}`,
        tag: normalizeTag(r.tag || ''),
        name: String(r.name || '未命名').trim(),
        donated,
        received,
        note: String(r.note || '').trim(),
        ratio,
        ratioLabel,
        qualified,
        status,
        statusLabel
      };
    });

  rows.sort((a, b) => {
    if (b.donated !== a.donated) return b.donated - a.donated;
    if (b.ratio !== a.ratio) return b.ratio - a.ratio;
    return a.received - b.received;
  });

  const avgRatio =
    totalReceived > 0 ? round2(totalDonated / totalReceived) : (totalDonated > 0 ? round2(totalDonated) : 0);

  return {
    totalDonated,
    totalReceived,
    avgRatio,
    qualifiedCount,
    warningCount,
    rows
  };
}

/**
 * 生成一键发群的本月捐兵红黑榜文案。
 */
export function formatDonationReportText(analysis, minGoal = 500) {
  if (!analysis || !Array.isArray(analysis.rows) || analysis.rows.length === 0) {
    return appendShareFooter('暂无捐兵统计记录，请先导入或录入成员捐收数据。');
  }

  const goal = Math.max(0, Number(minGoal) || 0);
  const { totalDonated, totalReceived, avgRatio, qualifiedCount, warningCount, rows } = analysis;

  const lines = [
    '【部落捐兵红黑榜】',
    `统计人数：${rows.length} 人 | 达标线：${goal} | 达标：${qualifiedCount} 人 | 预警：${warningCount} 人`,
    `总捐兵：${totalDonated} | 总收兵：${totalReceived} | 综合捐收比：${avgRatio}`,
    ''
  ];

  const topDonors = rows.filter((r) => r.donated > 0).slice(0, 5);
  if (topDonors.length > 0) {
    lines.push('🏆 捐兵红榜（前 5 名）：');
    topDonors.forEach((r, idx) => {
      lines.push(`${idx + 1}. ${r.name}：捐 ${r.donated} / 收 ${r.received}（捐收比 ${r.ratioLabel}）`);
    });
    lines.push('');
  }

  const warnings = rows.filter((r) => r.status === 'warning');
  const lows = rows.filter((r) => r.status === 'low');

  if (warnings.length > 0) {
    lines.push('🚨 只收不捐预警名单：');
    warnings.forEach((r, idx) => {
      lines.push(`${idx + 1}. ${r.name}：捐 ${r.donated} / 收 ${r.received}（${r.statusLabel}）`);
    });
    lines.push('');
  }

  if (lows.length > 0) {
    lines.push(`⚠️ 未达标提醒（< ${goal}）：`);
    lows.forEach((r, idx) => {
      lines.push(`${idx + 1}. ${r.name}：捐 ${r.donated} / 收 ${r.received}`);
    });
    lines.push('');
  }

  if (warnings.length === 0 && lows.length === 0) {
    lines.push('全员均已达到本月捐兵目标，感谢各位慷慨捐兵！');
  } else {
    lines.push('请未达标与预警成员抽空补捐，共同维护部落活跃氛围。');
  }

  return appendShareFooter(lines.join('\n'));
}

// ============================================================================
// CWL 8部落小组积分榜、7轮换人替补矩阵（R1~R7）与传奇杯日报分析引擎
// ============================================================================

const CWL_LEAGUE_MEDALS_8STARS = {
  'champion league i': [508, 501, 494, 487, 480, 473, 466, 459],
  'champion league ii': [464, 457, 450, 443, 436, 429, 422, 415],
  'champion league iii': [420, 413, 406, 399, 392, 385, 378, 371],
  'master league i': [380, 374, 368, 362, 356, 350, 344, 338],
  'master league ii': [340, 334, 328, 322, 316, 310, 304, 298],
  'master league iii': [300, 294, 288, 282, 276, 270, 264, 258],
  'crystal league i': [264, 259, 254, 249, 244, 239, 234, 229],
  'crystal league ii': [234, 229, 224, 219, 214, 209, 204, 199],
  'crystal league iii': [204, 199, 194, 189, 184, 179, 174, 169],
  'gold league i': [176, 172, 168, 164, 160, 156, 152, 148],
  'gold league ii': [156, 152, 148, 144, 140, 136, 132, 128],
  'gold league iii': [136, 132, 128, 124, 120, 116, 112, 108],
  'silver league i': [118, 115, 112, 109, 106, 103, 100, 97],
  'silver league ii': [103, 100, 97, 94, 91, 88, 85, 82],
  'silver league iii': [88, 85, 82, 79, 76, 73, 70, 67],
  'bronze league i': [72, 70, 68, 66, 64, 62, 60, 58],
  'bronze league ii': [56, 54, 52, 50, 48, 46, 44, 42],
  'bronze league iii': [40, 38, 36, 34, 32, 30, 28, 26]
};

function resolveCwlLeagueRules(leagueNameRaw = '') {
  const key = String(leagueNameRaw || '').trim().toLowerCase();
  let promote = 1;
  let demote = 2;
  let guaranteedBonusSlots = 2;

  if (key.includes('champion')) {
    guaranteedBonusSlots = 4;
    if (key.endsWith(' i') || key === 'champion i' || key.includes('champion league i') && !key.includes('ii') && !key.includes('iii')) {
      promote = 0;
      demote = 3;
    } else {
      promote = 1;
      demote = 2;
    }
  } else if (key.includes('master')) {
    guaranteedBonusSlots = 3;
    promote = 1;
    demote = 2;
  } else if (key.includes('crystal')) {
    guaranteedBonusSlots = 2;
    if (key.endsWith(' i') || (key.includes('crystal league i') && !key.includes('ii') && !key.includes('iii'))) {
      promote = 1;
      demote = 2;
    } else {
      promote = 2;
      demote = 2;
    }
  } else if (key.includes('gold')) {
    guaranteedBonusSlots = 2;
    promote = 2;
    demote = 2;
  } else if (key.includes('silver')) {
    guaranteedBonusSlots = 1;
    promote = 2;
    demote = key.includes('iii') ? 0 : 1;
  } else if (key.includes('bronze')) {
    guaranteedBonusSlots = 1;
    promote = 3;
    demote = 0;
  }

  const medalTable = CWL_LEAGUE_MEDALS_8STARS[key] || null;
  return { promote, demote, guaranteedBonusSlots, medalTable };
}

/**
 * 解析单届 CWL 小组赛完整档案（8 部落积分榜、升降级区、奖章与额外名额测算、7 轮对阵与 R1~R7 换人矩阵）。
 */
export function analyzeCwlGroupArchive(archiveData, ownClanTag = '', seasonMeta = null) {
  if (!archiveData || !Array.isArray(archiveData.clans)) return null;

  const normOwn =
    normalizeTag(ownClanTag) ||
    normalizeTag(archiveData.clanTag || archiveData.clans[0]?.tag || '');
  const leagueName = String(
    seasonMeta?.warLeague?.name ||
    seasonMeta?.leagueName ||
    archiveData.warLeague?.name ||
    archiveData.leagueName ||
    ''
  ).trim();
  const rules = resolveCwlLeagueRules(leagueName);

  // 初始化同组全部部落积分累加器
  const clanStatsMap = new Map();
  let ownClanObj = null;

  for (const clan of archiveData.clans) {
    if (!clan || typeof clan !== 'object') continue;
    const tag = normalizeTag(clan.tag || '');
    if (!tag) continue;
    const isOwn = Boolean(normOwn && tag === normOwn);
    if (isOwn) ownClanObj = clan;

    clanStatsMap.set(tag, {
      tag,
      name: String(clan.name || tag).trim(),
      clanLevel: Number(clan.clanLevel) || 0,
      isOwn,
      roundsPlayed: 0,
      wins: 0,
      ties: 0,
      losses: 0,
      attackStars: 0,
      winBonusStars: 0,
      totalStars: 0,
      rawDestruction: 0
    });
  }

  const ensureClanStat = (side) => {
    const tag = normalizeTag(side?.tag || '');
    if (!tag) return null;
    if (!clanStatsMap.has(tag)) {
      clanStatsMap.set(tag, {
        tag,
        name: String(side.name || tag).trim(),
        clanLevel: Number(side.clanLevel) || 0,
        isOwn: Boolean(normOwn && tag === normOwn),
        roundsPlayed: 0,
        wins: 0,
        ties: 0,
        losses: 0,
        attackStars: 0,
        winBonusStars: 0,
        totalStars: 0,
        rawDestruction: 0
      });
    }
    return clanStatsMap.get(tag);
  };

  // 初始化本部落大名单成员映射（准备构建 R1~R7 换人矩阵）
  const memberMatrixMap = new Map();
  const ensureMatrixMember = (m) => {
    if (!m || typeof m !== 'object') return null;
    const tag = normalizeTag(m.tag || '');
    const name = String(m.name || '').trim();
    const key = tag || name;
    if (!key) return null;
    if (!memberMatrixMap.has(key)) {
      memberMatrixMap.set(key, {
        tag,
        name: name || tag,
        th: Number(m.townHallLevel || m.townhallLevel || m.th) || 0,
        roundsPlayed: 0,
        attacksUsed: 0,
        missedAttacks: 0,
        totalStars: 0,
        totalDestruction: 0,
        triples: 0,
        cellByRound: new Map()
      });
    }
    const entry = memberMatrixMap.get(key);
    if (name && (!entry.name || entry.name === entry.tag)) entry.name = name;
    const th = Number(m.townHallLevel || m.townhallLevel || m.th) || 0;
    if (th > entry.th) entry.th = th;
    return entry;
  };

  if (Array.isArray(ownClanObj?.members)) {
    for (const m of ownClanObj.members) {
      ensureMatrixMember(m);
    }
  }

  const roundsArr = Array.isArray(archiveData.rounds) ? archiveData.rounds : [];
  const roundMatches = [];
  const scheduledRoundNums = new Set();

  roundsArr.forEach((roundObj, rIdx) => {
    const roundNum = rIdx + 1;
    const warTags = Array.isArray(roundObj?.warTags)
      ? roundObj.warTags
      : (Array.isArray(roundObj?.wars) ? roundObj.wars : []);

    let ownRoundMatch = null;

    for (const warItem of warTags) {
      if (!warItem || typeof warItem !== 'object' || !warItem.clan || !warItem.opponent) continue;

      const state = String(warItem.state || 'warEnded');
      const isEnded = state === 'warEnded' || state === 'ended';
      const isActive = isEnded || state === 'inWar';

      const cSide = warItem.clan;
      const oSide = warItem.opponent;
      const cStat = ensureClanStat(cSide);
      const oStat = ensureClanStat(oSide);

      const cStars = Number(cSide.stars) || 0;
      const oStars = Number(oSide.stars) || 0;
      const cDest = Number(cSide.destructionPercentage) || 0;
      const oDest = Number(oSide.destructionPercentage) || 0;

      if (isActive && cStat && oStat) {
        cStat.roundsPlayed += 1;
        oStat.roundsPlayed += 1;
        cStat.attackStars += cStars;
        oStat.attackStars += oStars;
        cStat.rawDestruction += cDest;
        oStat.rawDestruction += oDest;

        if (isEnded) {
          if (cStars > oStars || (cStars === oStars && cDest > oDest + 1e-6)) {
            cStat.wins += 1;
            cStat.winBonusStars += 10;
            oStat.losses += 1;
          } else if (oStars > cStars || (oStars === cStars && oDest > cDest + 1e-6)) {
            oStat.wins += 1;
            oStat.winBonusStars += 10;
            cStat.losses += 1;
          } else {
            cStat.ties += 1;
            oStat.ties += 1;
          }
        }
      }

      // 检查是否本部落在该场对阵中
      const sides = resolveWarSides(warItem, normOwn);
      if (sides && sides.ownSide) {
        const ownSide = sides.ownSide;
        const oppSide = sides.oppSide || {};
        const ownStars = Number(ownSide.stars) || 0;
        const oppStars = Number(oppSide.stars) || 0;
        const ownDest = round2(Number(ownSide.destructionPercentage) || 0);
        const oppDest = round2(Number(oppSide.destructionPercentage) || 0);

        let result = 'upcoming';
        let resultLabel = '未开战';
        if (isEnded) {
          if (ownStars > oppStars || (ownStars === oppStars && ownDest > oppDest + 1e-6)) {
            result = 'win';
            resultLabel = '胜';
          } else if (ownStars < oppStars || (ownStars === oppStars && oppDest > ownDest + 1e-6)) {
            result = 'loss';
            resultLabel = '负';
          } else {
            result = 'tie';
            resultLabel = '平';
          }
        } else if (state === 'inWar') {
          result = 'inWar';
          resultLabel = '进行中';
        } else if (state === 'preparation') {
          result = 'upcoming';
          resultLabel = '备战中';
        }

        if (state !== 'notInWar') {
          scheduledRoundNums.add(roundNum);
        }

        ownRoundMatch = {
          round: roundNum,
          state,
          result,
          resultLabel,
          ownStars,
          ownDestruction: ownDest,
          opponentName: String(oppSide.name || '未知对手').trim(),
          opponentTag: normalizeTag(oppSide.tag || ''),
          opponentStars: oppStars,
          opponentDestruction: oppDest
        };

        // 填充本轮上场成员格子
        const ownMembers = Array.isArray(ownSide.members) ? ownSide.members : [];
        for (const m of ownMembers) {
          const entry = ensureMatrixMember(m);
          if (!entry) continue;
          entry.roundsPlayed += 1;

          const attacks = Array.isArray(m.attacks) ? m.attacks : [];
          if (attacks.length > 0) {
            // CWL 每轮 1 刀，按第一刀记录（若异常有多刀则累加）
            let roundStars = 0;
            let roundDest = 0;
            for (const atk of attacks) {
              const st = Number(atk?.stars) || 0;
              roundStars += st;
              roundDest += Number(atk?.destructionPercentage) || 0;
              entry.attacksUsed += 1;
              if (st >= 3) entry.triples += 1;
            }
            const avgRoundDest = round1(roundDest / attacks.length);
            entry.totalStars += roundStars;
            entry.totalDestruction += roundDest;
            entry.cellByRound.set(roundNum, {
              round: roundNum,
              status: 'played',
              stars: roundStars,
              destruction: avgRoundDest,
              label: `${roundStars}★`
            });
          } else if (isEnded) {
            entry.missedAttacks += 1;
            entry.cellByRound.set(roundNum, {
              round: roundNum,
              status: 'missed',
              stars: 0,
              destruction: 0,
              label: '漏刀'
            });
          } else {
            entry.cellByRound.set(roundNum, {
              round: roundNum,
              status: 'pending',
              stars: null,
              destruction: null,
              label: '待出'
            });
          }
        }
      }
    }

    if (ownRoundMatch) {
      roundMatches.push(ownRoundMatch);
    } else if (roundNum <= 7) {
      roundMatches.push({
        round: roundNum,
        state: 'upcoming',
        result: 'upcoming',
        resultLabel: '未开战',
        ownStars: 0,
        ownDestruction: 0,
        opponentName: '待匹配',
        opponentTag: '',
        opponentStars: 0,
        opponentDestruction: 0
      });
    }
  });

  // 汇总同组 8 部落积分榜并排序（总星降序 -> 总摧毁率降序）
  const rawStandings = Array.from(clanStatsMap.values()).map((c) => ({
    ...c,
    totalStars: c.attackStars + c.winBonusStars,
    totalDestruction: round2(c.rawDestruction)
  }));

  rawStandings.sort((a, b) => {
    if (b.totalStars !== a.totalStars) return b.totalStars - a.totalStars;
    if (b.totalDestruction !== a.totalDestruction) return b.totalDestruction - a.totalDestruction;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.name.localeCompare(b.name);
  });

  const totalClans = rawStandings.length;
  const standings = rawStandings.map((c, idx) => {
    const rank = idx + 1;
    let zone = 'stay';
    let zoneLabel = '保级区';
    if (rules.promote > 0 && rank <= rules.promote) {
      zone = 'promote';
      zoneLabel = '晋级区';
    } else if (rules.demote > 0 && rank > totalClans - rules.demote) {
      zone = 'demote';
      zoneLabel = '降级区';
    }
    return {
      rank,
      tag: c.tag,
      name: c.name,
      clanLevel: c.clanLevel,
      isOwn: c.isOwn,
      roundsPlayed: c.roundsPlayed,
      wins: c.wins,
      ties: c.ties,
      losses: c.losses,
      attackStars: c.attackStars,
      winBonusStars: c.winBonusStars,
      totalStars: c.totalStars,
      totalDestruction: c.totalDestruction,
      zone,
      zoneLabel
    };
  });

  const ownStanding = standings.find((s) => s.isOwn) || null;
  const ownRank = ownStanding?.rank ?? null;
  const baseMedals8Stars =
    ownRank && rules.medalTable
      ? rules.medalTable[Math.min(ownRank, rules.medalTable.length) - 1]
      : 0;
  const winBonusSlots = ownStanding?.wins || 0;
  const medalEstimate = {
    leagueName: leagueName || '未知段位',
    ownRank,
    baseMedals8Stars,
    guaranteedBonusSlots: rules.guaranteedBonusSlots,
    winBonusSlots,
    totalBonusSlots: rules.guaranteedBonusSlots + winBonusSlots
  };

  // 构建 R1~R7 换人替补轮换矩阵与 8★ 满奖章进度（区分未排期「待定」与已排期未上场「休」）
  const substitutions = Array.from(memberMatrixMap.values()).map((entry) => {
    const cells = [];
    let benchRounds = 0;
    for (let r = 1; r <= 7; r += 1) {
      const hasScheduledWar = scheduledRoundNums.has(r);
      const existing = entry.cellByRound.get(r);
      if (existing) {
        cells.push(existing);
      } else if (!hasScheduledWar) {
        cells.push({
          round: r,
          status: 'unscheduled',
          stars: null,
          destruction: 0,
          label: '待定'
        });
      } else {
        benchRounds += 1;
        cells.push({
          round: r,
          status: 'bench',
          stars: null,
          destruction: null,
          label: '休'
        });
      }
    }
    const avgDestruction = entry.attacksUsed > 0 ? round2(entry.totalDestruction / entry.attacksUsed) : 0;
    const medalPercent = Math.min(100, 20 + entry.totalStars * 10);
    return {
      tag: entry.tag,
      name: entry.name,
      th: entry.th,
      roundsPlayed: entry.roundsPlayed,
      benchRounds,
      attacksUsed: entry.attacksUsed,
      missedAttacks: entry.missedAttacks,
      totalStars: entry.totalStars,
      totalDestruction: round1(entry.totalDestruction),
      triples: entry.triples,
      avgDestruction,
      medalPercent,
      reached8Stars: entry.totalStars >= 8,
      cells
    };
  });

  substitutions.sort((a, b) => {
    if (b.totalStars !== a.totalStars) return b.totalStars - a.totalStars;
    if (b.roundsPlayed !== a.roundsPlayed) return b.roundsPlayed - a.roundsPlayed;
    if (b.avgDestruction !== a.avgDestruction) return b.avgDestruction - a.avgDestruction;
    return b.th - a.th;
  });

  return {
    season: String(archiveData.season || seasonMeta?.season || ''),
    state: String(archiveData.state || seasonMeta?.state || ''),
    leagueName: leagueName || '未知段位',
    ownClanTag: normOwn,
    ownClanName: ownStanding?.name || String(ownClanObj?.name || '').trim(),
    standings,
    medalEstimate,
    roundMatches,
    substitutions
  };
}

/**
 * 分析玩家传奇杯当季/近期每日攻防曲线、配兵分享码与历届赛季结算。
 */
export function analyzePlayerLegend({
  playerTag = '',
  seasonData = null,
  seriesData = null,
  historyData = null
} = {}) {
  const normTag =
    normalizeTag(playerTag) ||
    normalizeTag(seriesData?.tag || '') ||
    normalizeTag(historyData?.items?.[0]?.tag || '');

  const rawSeries = extractItems(seriesData);
  const activeSeries = rawSeries.filter((item) => {
    if (!item || typeof item !== 'object') return false;
    const attacks = Number(item.attacks) || 0;
    const defenses = Number(item.defenses) || 0;
    const atkT = Number(item.attackTrophies) || 0;
    const defT = Number(item.defenseTrophies) || 0;
    return attacks > 0 || defenses > 0 || atkT !== 0 || defT !== 0;
  });

  const normalizedDaily = activeSeries
    .map((item) => {
      const day = String(item.day || '').slice(0, 10);
      const attacks = Math.max(0, Number(item.attacks) || 0);
      const defenses = Math.max(0, Number(item.defenses) || 0);
      const attackTrophies = Number(item.attackTrophies) || 0;
      const defenseLossAbs = Math.abs(Number(item.defenseTrophies) || 0);
      const defenseTrophies = defenseLossAbs === 0 ? 0 : -defenseLossAbs;
      const netTrophies = attackTrophies - defenseLossAbs;
      const closingTrophies =
        item.closingTrophies !== null && item.closingTrophies !== undefined && item.closingTrophies !== ''
          ? Number(item.closingTrophies)
          : null;
      const globalRank =
        item.globalRank !== null && item.globalRank !== undefined && item.globalRank !== ''
          ? Number(item.globalRank)
          : null;
      return {
        day,
        attacks,
        defenses,
        attackTrophies,
        defenseTrophies,
        defenseLossAbs,
        netTrophies,
        closingTrophies: Number.isFinite(closingTrophies) ? closingTrophies : null,
        globalRank: Number.isFinite(globalRank) ? globalRank : null
      };
    })
    .filter((d) => d.day);

  // 按日期倒序，保留最近 30 个活跃日
  normalizedDaily.sort((a, b) => b.day.localeCompare(a.day));
  const recent30 = normalizedDaily.slice(0, 30);

  const dailyRows = recent30.map((d) => ({
    day: d.day,
    attacks: d.attacks,
    defenses: d.defenses,
    attackTrophies: d.attackTrophies,
    defenseTrophies: d.defenseTrophies,
    netTrophies: d.netTrophies,
    closingTrophies: d.closingTrophies,
    globalRank: d.globalRank
  }));

  // 按日期正序供前端绘 SVG 趋势图
  const chartPoints = [...recent30]
    .reverse()
    .map((d) => ({
      day: d.day,
      shortDay: d.day.length >= 10 ? d.day.slice(5) : d.day,
      attackTrophies: d.attackTrophies,
      defenseLossAbs: d.defenseLossAbs,
      netTrophies: d.netTrophies,
      closingTrophies: d.closingTrophies
    }));

  const activeDaysCount = dailyRows.length;
  const sumDailyAttacks = dailyRows.reduce((s, d) => s + d.attacks, 0);
  const sumDailyDefenses = dailyRows.reduce((s, d) => s + d.defenses, 0);
  const sumDailyAtkTrophies = dailyRows.reduce((s, d) => s + d.attackTrophies, 0);
  const sumDailyDefLossAbs = recent30.reduce((s, d) => s + d.defenseLossAbs, 0);
  const sumDailyNet = dailyRows.reduce((s, d) => s + d.netTrophies, 0);

  const sStats = seasonData?.stats && typeof seasonData.stats === 'object' ? seasonData.stats : null;
  const attacks = sStats && Number.isFinite(Number(sStats.attacks)) ? Number(sStats.attacks) : sumDailyAttacks;
  const defenses = sStats && Number.isFinite(Number(sStats.defenses)) ? Number(sStats.defenses) : sumDailyDefenses;
  const attackTriples = sStats && Number.isFinite(Number(sStats.attackTriples)) ? Number(sStats.attackTriples) : 0;
  const defenseTriples = sStats && Number.isFinite(Number(sStats.defenseTriples)) ? Number(sStats.defenseTriples) : 0;
  const tripleRate = attacks > 0 ? round1((attackTriples / attacks) * 100) : 0;

  let averageOffense = 0;
  if (sStats && Number.isFinite(Number(sStats.averageOffense)) && attacks > 0) {
    averageOffense = round2(Number(sStats.averageOffense));
  } else if (sumDailyAttacks > 0) {
    averageOffense = round2(sumDailyAtkTrophies / sumDailyAttacks);
  }

  let averageDefense = 0;
  if (sStats && Number.isFinite(Number(sStats.averageDefense)) && defenses > 0) {
    const absVal = Math.abs(round2(Number(sStats.averageDefense)));
    averageDefense = absVal === 0 ? 0 : -absVal;
  } else if (sumDailyDefenses > 0) {
    const absVal = Math.abs(round2(sumDailyDefLossAbs / sumDailyDefenses));
    averageDefense = absVal === 0 ? 0 : -absVal;
  }

  const netPerDayAvg = activeDaysCount > 0 ? round1(sumDailyNet / activeDaysCount) : 0;

  // 提取当季传奇实测配兵链接（去重最多 4 条）
  const rawShareCodes = Array.isArray(seasonData?.armyShareCodes) ? seasonData.armyShareCodes : [];
  const seenCodes = new Set();
  const armyLinks = [];
  for (const rawCode of rawShareCodes) {
    const code = String(rawCode || '').trim();
    if (!code || seenCodes.has(code)) continue;
    seenCodes.add(code);
    armyLinks.push({
      index: armyLinks.length + 1,
      shareCode: code,
      copyUrl: `https://link.clashofclans.com/en?action=CopyArmy&army=${encodeURIComponent(code)}`
    });
    if (armyLinks.length >= 4) break;
  }

  // 提取历届传奇赛季结算档案（最多 12 届）
  const rawHistory = extractItems(historyData);
  const pastSeasons = rawHistory
    .filter((item) => item && typeof item === 'object')
    .sort((a, b) => {
      const ta = parseCoCTime(a.seasonEnd || a.seasonStart || a.season)?.getTime() || 0;
      const tb = parseCoCTime(b.seasonEnd || b.seasonStart || b.season)?.getTime() || 0;
      if (tb !== ta) return tb - ta;
      return String(b.season || '').localeCompare(String(a.season || ''));
    })
    .slice(0, 12)
    .map((item) => {
      const seasonStr = String(item.season || item.seasonEnd || item.seasonStart || '');
      const ymMatch = /(\d{4}-\d{2})/.exec(seasonStr);
      return {
        season: ymMatch ? ymMatch[1] : seasonStr,
        trophies: Number(item.trophies) || 0,
        leagueName: String(item.league?.name || item.leagueName || 'Legend League').trim(),
        attackWins: Number(item.attackWins) || 0,
        expLevel: Number(item.expLevel) || 0,
        name: String(item.name || '').trim()
      };
    });

  const playerName =
    pastSeasons.find((p) => p.name)?.name ||
    String(seasonData?.name || seriesData?.name || '').trim() ||
    '';

  const hasLegendData = Boolean(
    activeDaysCount > 0 ||
    attacks > 0 ||
    defenses > 0 ||
    pastSeasons.length > 0
  );

  return {
    playerTag: normTag,
    playerName,
    hasLegendData,
    seasonStart: String(seasonData?.seasonStart || ''),
    seasonEnd: String(seasonData?.seasonEnd || ''),
    stats: {
      attacks,
      defenses,
      attackTriples,
      defenseTriples,
      tripleRate,
      averageOffense,
      averageDefense,
      netPerDayAvg
    },
    activeDaysCount,
    dailyRows,
    chartPoints,
    armyLinks,
    pastSeasons
  };
}

function formatIntComma(num) {
  return Math.round(Number(num) || 0).toLocaleString('en-US');
}

function resolveWarSummaryFields(currentWar, isSynced) {
  if (!isSynced) {
    return { warState: 'notInWar', warStatusLabel: '未同步', warScoreText: '-' };
  }
  const state = String(currentWar?.state || 'notInWar');
  const teamSize = Math.max(0, Number(currentWar?.teamSize) || 0);
  const ownStars = currentWar?.clan ? Math.max(0, Number(currentWar.clan.stars) || 0) : null;
  const oppStars = currentWar?.opponent ? Math.max(0, Number(currentWar.opponent.stars) || 0) : null;

  if (state === 'inWar') {
    return {
      warState: 'inWar',
      warStatusLabel: '战斗日',
      warScoreText: ownStars !== null && oppStars !== null ? `${ownStars}★:${oppStars}★` : '对战中'
    };
  }
  if (state === 'preparation') {
    return {
      warState: 'preparation',
      warStatusLabel: '备战日',
      warScoreText: teamSize > 0 ? `${teamSize}v${teamSize}` : '备战中'
    };
  }
  if (state === 'warEnded') {
    return {
      warState: 'warEnded',
      warStatusLabel: '已结束',
      warScoreText: ownStars !== null && oppStars !== null ? `${ownStars}★:${oppStars}★` : '已结束'
    };
  }
  if (state === 'private') {
    return {
      warState: 'private',
      warStatusLabel: '私密战绩',
      warScoreText: '未公开'
    };
  }
  return {
    warState: 'notInWar',
    warStatusLabel: '休战中',
    warScoreText: '-'
  };
}

/**
 * 汇总 13 个兄弟部落联盟总览与招人空位榜。
 * 按总捐兵降序排列；若尚未配置同步则按兄弟部落清单顺序返回。
 */
export function buildAllianceOverview(allianceLive, allianceClans = []) {
  const configured = Boolean(allianceLive?.configured);
  const updatedAt = String(allianceLive?.updatedAt || '');
  const liveMap = allianceLive?.clans && typeof allianceLive.clans === 'object' ? allianceLive.clans : {};

  // 建立归一化标签到实时数据的映射，兼容键未归一化或大小写不一致场景
  const normalizedLiveMap = new Map();
  for (const [k, v] of Object.entries(liveMap)) {
    const tag = normalizeTag(v?.tag || k);
    if (tag && v && typeof v === 'object') {
      normalizedLiveMap.set(tag, v);
    }
  }

  // 合并清单顺序与实时数据中的部落（清单优先，去重）
  const orderedEntries = [];
  const seenTags = new Set();

  if (Array.isArray(allianceClans)) {
    for (const item of allianceClans) {
      if (!item || typeof item !== 'object') continue;
      const tag = normalizeTag(item.tag || '');
      if (!tag || seenTags.has(tag)) continue;
      seenTags.add(tag);
      orderedEntries.push({ tag, fallbackName: String(item.name || '').trim() });
    }
  }

  for (const [tag, liveObj] of normalizedLiveMap.entries()) {
    if (seenTags.has(tag)) continue;
    seenTags.add(tag);
    orderedEntries.push({ tag, fallbackName: String(liveObj.alias || liveObj.name || '').trim() });
  }

  const rawRows = orderedEntries.map((entry, idx) => {
    const live = normalizedLiveMap.get(entry.tag) || null;
    const memberCount = Math.max(
      0,
      Number(live?.memberCount) || (Array.isArray(live?.members) ? live.members.length : 0)
    );
    const totalDonations = Math.max(0, Number(live?.totalDonations) || 0);
    const totalReceived = Math.max(0, Number(live?.totalReceived) || 0);
    const warWinStreak = Math.max(0, Number(live?.warWinStreak) || 0);

    const isSynced = Boolean(
      configured &&
      live &&
      !live.error &&
      (memberCount > 0 || (Array.isArray(live.members) && live.members.length > 0))
    );
    const vacancies = isSynced ? Math.max(0, 50 - memberCount) : 0;

    const { warState, warStatusLabel, warScoreText } = resolveWarSummaryFields(live?.currentWar, isSynced);
    const raidMedals = isSynced ? Math.max(0, Number(live?.raidWeekend?.estimatedMedals) || 0) : 0;
    const raidUnfinished = isSynced ? Math.max(0, Number(live?.raidWeekend?.unfinishedCount) || 0) : 0;
    const suspectCount = isSynced ? Math.max(0, Number(live?.inactiveRadar?.suspectCount) || 0) : 0;

    const name = String(live?.name || entry.fallbackName || live?.alias || entry.tag).trim();

    return {
      _order: idx,
      tag: entry.tag,
      name,
      isSynced,
      synced: isSynced,
      memberCount: isSynced ? memberCount : 0,
      vacancies,
      totalDonations: isSynced ? totalDonations : 0,
      totalReceived: isSynced ? totalReceived : 0,
      warWinStreak: isSynced ? warWinStreak : 0,
      warState,
      warStatusLabel,
      warScoreText,
      raidMedals,
      raidUnfinished,
      suspectCount
    };
  });

  if (configured) {
    rawRows.sort((a, b) => {
      if (b.totalDonations !== a.totalDonations) return b.totalDonations - a.totalDonations;
      if (b.memberCount !== a.memberCount) return b.memberCount - a.memberCount;
      return a._order - b._order;
    });
  }

  const rows = rawRows.map(({ _order, ...rest }) => rest);
  let totalMembers = 0;
  let totalVacancies = 0;
  let totalDonations = 0;
  let activeWarCount = 0;

  for (const r of rows) {
    totalMembers += r.memberCount;
    totalVacancies += r.vacancies;
    totalDonations += r.totalDonations;
    if (r.warState === 'inWar' || r.warState === 'preparation') {
      activeWarCount += 1;
    }
  }

  return {
    updatedAt,
    configured,
    totalMembers,
    totalVacancies,
    totalDonations,
    activeWarCount,
    rows
  };
}

/**
 * 生成适合发 519 人大群的「13 盟招人空位 & 实时活跃总榜」纯文本。
 * 优先列出有空位的兄弟部落（如 缺3人），再列满员部落与总捐兵/连胜。
 */
export function formatAllianceRecruitText(overview) {
  const rows = Array.isArray(overview?.rows) ? overview.rows : [];
  const count = rows.length || 13;

  if (rows.length === 0) {
    return appendShareFooter(`【${count} 盟招人空位 & 实时活跃总榜】\n暂无兄弟部落实时数据，请稍后再试。`);
  }
  if (!overview?.configured) {
    return appendShareFooter(`【${count} 盟招人空位 & 实时活跃总榜】\n兄弟部落实时数据暂未同步，请稍后刷新查看。`);
  }

  const isRowSynced = (r) => {
    if (typeof r?.isSynced === 'boolean') return r.isSynced;
    if (typeof r?.synced === 'boolean') return r.synced;
    return Number(r?.memberCount) > 0;
  };
  const openRows = rows.filter((r) => isRowSynced(r) && Number(r.vacancies) > 0);
  const fullRows = rows.filter((r) => isRowSynced(r) && Number(r.vacancies) === 0);
  const unsyncedRows = rows.filter((r) => !isRowSynced(r));
  const updatedDate = parseCoCTime(overview.updatedAt);
  const dateText = updatedDate ? formatDateShort(updatedDate) : '';

  const lines = [
    `【${count} 盟招人空位 & 实时活跃总榜】`,
    `总人数：${overview.totalMembers} 人 | 招人空位：${overview.totalVacancies} 席 | 总捐兵：${formatIntComma(overview.totalDonations)}${dateText ? ` | 更新：${dateText}` : ''}`,
    ''
  ];

  lines.push(`🟢 有空位可进（共 ${openRows.length} 个）：`);
  if (openRows.length === 0) {
    lines.push(
      fullRows.length > 0
        ? '· 当前已同步兄弟部落均已满员，如需进盟请私信管理协调。'
        : '· 当前暂无已同步空位信息，请稍后刷新或私信管理确认。'
    );
  } else {
    for (const r of openRows) {
      const extras = [`捐兵 ${formatIntComma(r.totalDonations)}`];
      if (r.warWinStreak > 0) extras.push(`${r.warWinStreak}连胜`);
      if (r.raidMedals > 0) extras.push(`都城奖章 ${r.raidMedals}`);
      lines.push(`· ${r.name}（${r.tag}）：${r.memberCount}/50（缺${r.vacancies}人） | ${extras.join(' | ')}`);
    }
  }

  if (fullRows.length > 0) {
    lines.push('');
    lines.push(`🔒 满员主力部落（共 ${fullRows.length} 个）：`);
    for (const r of fullRows) {
      const extras = [`捐兵 ${formatIntComma(r.totalDonations)}`];
      if (r.warWinStreak > 0) extras.push(`${r.warWinStreak}连胜`);
      if (r.raidMedals > 0) extras.push(`都城奖章 ${r.raidMedals}`);
      lines.push(`· ${r.name}（${r.tag}）：满员 ${r.memberCount}/50 | ${extras.join(' | ')}`);
    }
  }

  if (unsyncedRows.length > 0) {
    lines.push('');
    lines.push(`⏳ 【暂未同步】（共 ${unsyncedRows.length} 个）：`);
    for (const r of unsyncedRows) {
      lines.push(`· ${r.name}（${r.tag}）：暂无实时人数`);
    }
  }

  lines.push('');
  lines.push('需要进盟或调换兄弟部落的群友，请直接带游戏标签私信管理安排！');
  return appendShareFooter(lines.join('\n'));
}

/**
 * 生成首领清理低活跃/疑似死鱼提醒纯文本（含对比天数、疑似死鱼与待观察名单）。
 */
export function formatInactiveRadarText(clanName, radar) {
  const title = String(clanName || '本部落').trim() || '本部落';
  if (!radar || !Array.isArray(radar.rows)) {
    return appendShareFooter(`【${title} 低活跃 / 疑似死鱼提醒】\n暂无活跃度对比数据，待每日快照积累后自动生成。`);
  }

  const compareDays = Math.max(0, Number(radar.compareDays) || 0);
  const compareDate = String(radar.compareDate || '').trim();
  const suspects = radar.rows.filter((r) => r && r.status === 'suspect');
  const watches = radar.rows.filter((r) => r && r.status === 'watch');
  const suspectCount = Number.isFinite(Number(radar.suspectCount)) ? Number(radar.suspectCount) : suspects.length;
  const watchCount = Number.isFinite(Number(radar.watchCount)) ? Number(radar.watchCount) : watches.length;

  const periodText = compareDays >= 1
    ? `近 ${compareDays} 天${compareDate ? `（基线 ${compareDate}）` : ''}`
    : `首日基线（0 天，暂无跨日对比${compareDate ? `，基线 ${compareDate}` : ''}）`;

  const lines = [
    `【${title} 低活跃 / 疑似死鱼提醒】`,
    `对比周期：${periodText} | 疑似死鱼 ${suspectCount} 人 | 待观察 ${watchCount} 人`
  ];

  if (suspects.length > 0) {
    lines.push('');
    lines.push('🔴 疑似死鱼名单（建议核实后清理）：');
    suspects.forEach((r, idx) => {
      const meta = [r.roleLabel || '成员', r.townHallLevel ? `TH${r.townHallLevel}` : ''].filter(Boolean).join(' · ');
      const reason = String(r.reason || `近${compareDays}天零捐零收零突袭且杯数未动`).trim();
      lines.push(`${idx + 1}. ${r.name}${r.tag ? `（${r.tag}）` : ''}${meta ? ` [${meta}]` : ''}：${reason}`);
    });
  }

  if (watches.length > 0) {
    lines.push('');
    lines.push('🟡 待观察名单（建议留意近两日活跃情况）：');
    watches.forEach((r, idx) => {
      const meta = [r.roleLabel || '成员', r.townHallLevel ? `TH${r.townHallLevel}` : ''].filter(Boolean).join(' · ');
      const reason = String(r.reason || '本季零捐零收且未打都城').trim();
      lines.push(`${idx + 1}. ${r.name}${r.tag ? `（${r.tag}）` : ''}${meta ? ` [${meta}]` : ''}：${reason}`);
    });
  }

  if (suspects.length === 0 && watches.length === 0) {
    lines.push('');
    lines.push('✅ 本周期全员活跃，暂无疑似死鱼或待观察成员。');
  } else {
    lines.push('');
    lines.push('请相关成员尽快上线捐兵或参加周末都城，有特殊情况请提前向首领/副首领报备。');
  }

  return appendShareFooter(lines.join('\n'));
}

function normalizeSearchTagToken(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^#/, '')
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0');
}

/**
 * 跨 13 盟按玩家昵称 / #标签 / 部落名+昵称实时搜索现役成员。
 * 优先级：精确标签 > 精确昵称 > 昵称前缀 > 昵称包含 > 标签前缀/包含 > 部落+昵称联合 > 捐兵降序。
 */
export function searchAllianceMembers(allianceLive, query, options = {}) {
  const rawQuery = String(query ?? '').trim();
  const limitRaw = options?.limit ?? 20;
  const limit = Number.isFinite(Number(limitRaw)) ? Math.max(0, Math.floor(Number(limitRaw))) : 20;

  if (!rawQuery || !allianceLive || typeof allianceLive !== 'object') {
    return { query: rawQuery, total: 0, matches: [] };
  }

  // 1. 优先汇总 allianceLive.clans 下各部落完整成员，再用 memberDirectory 补齐缺失项
  const pool = [];
  const seenTags = new Set();

  const clansObj = allianceLive.clans && typeof allianceLive.clans === 'object' ? allianceLive.clans : {};
  for (const [rawClanKey, clan] of Object.entries(clansObj)) {
    if (!clan || typeof clan !== 'object') continue;
    const clanTag = normalizeTag(clan.tag || rawClanKey);
    const clanName = String(clan.name || clan.alias || clanTag).trim();
    const members = Array.isArray(clan.members) ? clan.members : [];
    for (const m of members) {
      if (!m || typeof m !== 'object') continue;
      const tag = normalizeTag(m.tag || '');
      if (tag && seenTags.has(tag)) continue;
      if (tag) seenTags.add(tag);
      pool.push({
        tag,
        name: String(m.name || '').trim() || tag || '未知玩家',
        clanTag,
        clanName,
        th: Math.max(0, Number(m.th ?? m.townHallLevel ?? m.townhallLevel ?? 0) || 0),
        roleLabel: String(m.roleLabel || '成员').trim() || '成员',
        donations: Math.max(0, Number(m.donations) || 0),
        received: Math.max(0, Number(m.received ?? m.donationsReceived ?? 0) || 0),
        trophies: Math.max(0, Number(m.trophies) || 0)
      });
    }
  }

  const dirObj =
    allianceLive.memberDirectory && typeof allianceLive.memberDirectory === 'object'
      ? allianceLive.memberDirectory
      : {};
  for (const [rawKey, entry] of Object.entries(dirObj)) {
    if (!entry || typeof entry !== 'object') continue;
    const tag = normalizeTag(entry.tag || rawKey);
    if (!tag || seenTags.has(tag)) continue;
    seenTags.add(tag);
    pool.push({
      tag,
      name: String(entry.name || '').trim() || tag,
      clanTag: normalizeTag(entry.clanTag || ''),
      clanName: String(entry.clanName || '').trim(),
      th: Math.max(0, Number(entry.th ?? entry.townHallLevel ?? 0) || 0),
      roleLabel: String(entry.roleLabel || '成员').trim() || '成员',
      donations: Math.max(0, Number(entry.donations) || 0),
      received: Math.max(0, Number(entry.received ?? entry.donationsReceived ?? 0) || 0),
      trophies: Math.max(0, Number(entry.trophies) || 0)
    });
  }

  // 2. 构造多维匹配键
  const qLower = rawQuery.toLowerCase();
  const qCompact = qLower.replace(/\s+/g, '');
  const qTokens = qLower.split(/\s+/).filter(Boolean);
  const qHasHash = rawQuery.startsWith('#');
  const qTagClean = normalizeSearchTagToken(rawQuery);
  const canMatchPartialTag = qTagClean.length > 0 && (qHasHash || qTagClean.length >= 3);

  const scored = [];
  for (const member of pool) {
    const mNameLower = member.name.toLowerCase();
    const mNameCompact = mNameLower.replace(/\s+/g, '');
    const mClanLower = member.clanName.toLowerCase();
    const mClanCompact = mClanLower.replace(/\s+/g, '');
    const mTagClean = normalizeSearchTagToken(member.tag);

    let rank = 0;
    let matchType = '';

    if (qTagClean.length > 0 && mTagClean && mTagClean === qTagClean) {
      rank = 1;
      matchType = 'exact_tag';
    } else if (mNameLower === qLower || (qCompact.length > 0 && mNameCompact === qCompact)) {
      rank = 2;
      matchType = 'exact_name';
    } else if (mNameLower.startsWith(qLower) || (qCompact.length > 0 && mNameCompact.startsWith(qCompact))) {
      rank = 3;
      matchType = 'name_prefix';
    } else if (mNameLower.includes(qLower) || (qCompact.length > 0 && mNameCompact.includes(qCompact))) {
      rank = 4;
      matchType = 'name_contains';
    } else if (canMatchPartialTag && mTagClean && mTagClean.startsWith(qTagClean)) {
      rank = 5;
      matchType = 'tag_prefix';
    } else if (canMatchPartialTag && mTagClean && mTagClean.includes(qTagClean)) {
      rank = 6;
      matchType = 'tag_contains';
    } else if (qTokens.length >= 2) {
      const allMatched = qTokens.every((tok) => {
        const tokCompact = tok.replace(/\s+/g, '');
        const tokTag = normalizeSearchTagToken(tok);
        return (
          (tokCompact && mNameCompact.includes(tokCompact)) ||
          (tokCompact && mClanCompact.includes(tokCompact)) ||
          (tokTag.length >= 2 && mTagClean && mTagClean.includes(tokTag))
        );
      });
      if (allMatched) {
        rank = 7;
        matchType = 'clan_and_name';
      }
    } else if (qCompact.length > 0 && mClanCompact.includes(qCompact)) {
      rank = 8;
      matchType = 'clan_match';
    }

    if (rank > 0) {
      scored.push({
        rank,
        item: {
          ...member,
          matchType
        }
      });
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (b.item.donations !== a.item.donations) return b.item.donations - a.item.donations;
    if (b.item.th !== a.item.th) return b.item.th - a.item.th;
    return a.item.name.localeCompare(b.item.name);
  });

  return {
    query: rawQuery,
    total: scored.length,
    matches: scored.slice(0, limit).map((s) => s.item)
  };
}
