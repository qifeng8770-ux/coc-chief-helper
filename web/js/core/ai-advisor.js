/**
 * 0 元实时问 AI 军师 · 前端纯逻辑核心模块（零外部依赖）
 * - 负责预设场景定义、村庄/全服大数据白名单脱敏摘要、提问校验与历史裁剪
 * - 负责 100% 先转义后排版的防 XSS 回答 HTML 渲染
 * - 负责调用 Supabase RPC (get_ai_advisor_quota) 与 Edge Function (/functions/v1/ai-advisor)
 */

import {
  CLOUD_SYNC_CONFIG,
  isCloudSyncConfigured
} from './cloud-sync.js?v=20261224-20';

const MAX_QUESTION_LEN = 600;
const MAX_HISTORY_ITEMS = 6;
const MAX_HISTORY_ITEM_LEN = 800;
const QUOTA_TIMEOUT_MS = 10000;
const ADVISOR_TIMEOUT_MS = 28000;

export const AI_ADVISOR_PRESETS = [
  {
    id: 'diagnose_village',
    label: '🏠 诊断我的村庄',
    prompt:
      '请结合我当前的村庄大本、六王等级、英雄装备与施工队列，诊断下一步最优先升级的 3 个目标和矿石分配建议。'
  },
  {
    id: 'match_army',
    label: '⚔️ 按我现有装备配兵',
    prompt:
      '根据我目前已成型的英雄装备和大本等级，推荐 2 套当前版本胜率最高、最稳的配兵流派及操作要点。'
  },
  {
    id: 'equip_priority',
    label: '🔨 史诗装备升级顺序',
    prompt:
      '结合当前传奇杯大数据胜率和我现有的装备情况，我的闪亮/星辉矿石接下来优先喂哪两件装备性价比最高？'
  },
  {
    id: 'war_attack_tip',
    label: '🎯 部落战稳三星思路',
    prompt:
      '当前大本版本打部落战和CWL联赛，最稳的保二争三开局清边与大守护技能释放节奏是什么？'
  }
];

const PRESET_MAP = new Map(AI_ADVISOR_PRESETS.map((item) => [item.id, item]));

function trimBaseUrl(rawUrl) {
  return String(rawUrl || '').trim().replace(/\/+$/, '');
}

function toFiniteNumber(value, fallback = null) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineSafe(escapedText) {
  return String(escapedText || '').replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
}

function normalizeQuotaPayload(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const limit = Math.max(0, Math.floor(Number(raw.limit) || 0));
  const used = Math.max(0, Math.floor(Number(raw.used) || 0));
  const remaining =
    raw.remaining !== undefined && raw.remaining !== null
      ? Math.max(0, Math.floor(Number(raw.remaining) || 0))
      : Math.max(0, limit - used);
  return {
    allowed: Boolean(raw.allowed ?? remaining > 0),
    used,
    limit,
    remaining,
    usage_date: String(raw.usage_date || '').trim(),
    is_admin: Boolean(raw.is_admin)
  };
}

function assertCloudConfig(cfg) {
  if (!isCloudSyncConfigured(cfg)) {
    throw new Error('当前未启用云端服务');
  }
  return {
    baseUrl: trimBaseUrl(cfg.url),
    anonKey: String(cfg.anonKey).trim()
  };
}

function extractAccessToken(session, emptyMsg = '请先登录云端账号') {
  const token = String(session?.accessToken || session?.access_token || '').trim();
  if (!token) {
    const err = new Error(emptyMsg);
    err.status = 401;
    err.code = 'unauthorized';
    throw err;
  }
  return token;
}

async function fetchJsonWithTimeout(url, { method = 'POST', headers = {}, body, timeoutMs }) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, Math.max(50, Number(timeoutMs) || ADVISOR_TIMEOUT_MS));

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
    return { res, parsed };
  } catch (err) {
    if (timedOut || err?.name === 'AbortError') {
      const timeoutErr = new Error('timeout');
      timeoutErr.isTimeout = true;
      timeoutErr.name = 'AbortError';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 提取纯白名单村庄与全服大数据摘要，供 AI 军师上下文使用
 * 严禁包含邮箱、token、账号 ID 等任何隐私或凭据字段
 */
export function buildVillageAdvisorContext(profile, officialPlayer, globalMeta) {
  const safeProfile = profile && typeof profile === 'object' && !Array.isArray(profile) ? profile : null;
  const safeOfficial =
    officialPlayer && typeof officialPlayer === 'object' && !Array.isArray(officialPlayer)
      ? officialPlayer
      : null;
  const safeMeta =
    globalMeta && typeof globalMeta === 'object' && !Array.isArray(globalMeta) ? globalMeta : null;

  const rawTh = safeProfile?.townHall ?? safeOfficial?.th ?? safeOfficial?.townHallLevel ?? null;
  const townHallNum = toFiniteNumber(rawTh, null);
  const townHall = townHallNum && townHallNum > 0 ? Math.floor(townHallNum) : null;

  // 1. 六王等级摘要
  const rawHeroes = Array.isArray(safeProfile?.heroes) && safeProfile.heroes.length > 0
    ? safeProfile.heroes
    : Array.isArray(safeOfficial?.heroes)
      ? safeOfficial.heroes.filter(
          (h) => !h?.village || String(h.village).toLowerCase() === 'home'
        )
      : [];

  const heroLevels = rawHeroes
    .filter((h) => h && typeof h === 'object')
    .map((h) => ({
      name: String(h.name || h.short || h.key || '').trim(),
      level: Math.max(0, Math.floor(Number(h.level ?? h.lvl ?? 0) || 0)),
      upgrading: Boolean(h.upgrading)
    }))
    .filter((h) => Boolean(h.name))
    .slice(0, 6);

  // 2. 已成型与未成型/缺失史诗装备摘要 + 神话/新版本装备摘要
  let readyEpics = [];
  if (Array.isArray(safeProfile?.readyEpics) && safeProfile.readyEpics.length > 0) {
    readyEpics = safeProfile.readyEpics
      .map((e) => {
        if (typeof e === 'string' && e.trim()) return { name: e.trim(), level: 0 };
        if (!e || typeof e !== 'object') return null;
        return {
          name: String(e.label || e.name || e.key || '').trim(),
          level: Math.max(0, Math.floor(Number(e.level ?? e.lvl ?? 0) || 0))
        };
      })
      .filter((e) => Boolean(e && e.name))
      .slice(0, 20);
  } else if (Array.isArray(safeOfficial?.equipment)) {
    readyEpics = safeOfficial.equipment
      .filter((e) => e && typeof e === 'object' && Number(e.maxLevel || 0) >= 27 && Number(e.level || 0) >= 18)
      .map((e) => ({
        name: String(e.label || e.name || '').trim(),
        level: Math.max(0, Math.floor(Number(e.level || 0) || 0))
      }))
      .filter((e) => Boolean(e.name))
      .slice(0, 20);
  }

  let mythicEquipments = [];
  if (Array.isArray(safeProfile?.unknownNewEquipments) && safeProfile.unknownNewEquipments.length > 0) {
    mythicEquipments = safeProfile.unknownNewEquipments
      .filter((e) => e && typeof e === 'object' && Number(e.level ?? 0) > 0)
      .map((e) => ({
        name: String(e.label || e.name || (e.id ? `新装备 #${e.id}` : '')).trim(),
        level: Math.max(0, Math.floor(Number(e.level ?? 0) || 0))
      }))
      .filter((e) => Boolean(e.name))
      .slice(0, 8);
  } else if (Array.isArray(safeOfficial?.equipment)) {
    mythicEquipments = safeOfficial.equipment
      .filter((e) => e && typeof e === 'object' && /blizzard\s*axe/i.test(String(e.name || '')) && Number(e.level || 0) > 0)
      .map((e) => ({
        name: '蛮王 · 暴风雪战斧（神话）',
        level: Math.max(0, Math.floor(Number(e.level || 0) || 0))
      }))
      .slice(0, 4);
  }

  let missingEpics = [];
  if (Array.isArray(safeProfile?.lowLevelEpics) && safeProfile.lowLevelEpics.length > 0) {
    missingEpics = safeProfile.lowLevelEpics
      .filter((e) => e && typeof e === 'object')
      .map((e) => ({
        name: String(e.label || e.name || e.key || '').trim(),
        level: Math.max(0, Math.floor(Number(e.level ?? e.lvl ?? 0) || 0))
      }))
      .filter((e) => Boolean(e.name))
      .slice(0, 16);
  } else if (Array.isArray(safeProfile?.missingItems) && safeProfile.missingItems.length > 0) {
    missingEpics = safeProfile.missingItems
      .map((k) => String(k || '').trim())
      .filter(Boolean)
      .slice(0, 16)
      .map((name) => ({ name, level: 0 }));
  }

  // 3. 当前施工队列摘要（优先读取 village-parser 真实输出字段 toLevel）
  const activeUpgrades = Array.isArray(safeProfile?.activeUpgrades)
    ? safeProfile.activeUpgrades
        .filter((u) => u && typeof u === 'object')
        .map((u) => ({
          name: String(u.name || u.label || '').trim(),
          targetLevel: Math.max(0, Math.floor(Number(u.toLevel ?? u.targetLevel ?? u.nextLevel ?? u.level ?? 0) || 0)),
          timerText: String(u.timerText || '').trim().slice(0, 32)
        }))
        .filter((u) => Boolean(u.name))
        .slice(0, 10)
    : [];

  // 4. 落后短板防御摘要
  const underleveledDefenses = Array.isArray(safeProfile?.underleveledDefenses)
    ? safeProfile.underleveledDefenses
        .filter((d) => d && typeof d === 'object')
        .map((d) => ({
          name: String(d.name || d.label || '').trim(),
          minLevel: Math.max(0, Math.floor(Number(d.minLevel || 0) || 0)),
          maxLevel: Math.max(0, Math.floor(Number(d.maxLevel || 0) || 0)),
          count: Math.max(1, Math.floor(Number(d.count || 1) || 1))
        }))
        .filter((d) => Boolean(d.name))
        .slice(0, 8)
    : [];

  const metaCtx = buildGlobalMetaAdvisorContext(safeMeta);
  const topMetaCombos = metaCtx ? metaCtx.topMetaCombos : [];

  // 严格按真实导入/档案数据判定 hasProfile，绝不把未导入时的默认 TH19 当作已有档案
  const hasProfile = Boolean(
    safeProfile?.importedAt ||
      heroLevels.length > 0 ||
      readyEpics.length > 0 ||
      mythicEquipments.length > 0 ||
      activeUpgrades.length > 0 ||
      underleveledDefenses.length > 0 ||
      (safeOfficial && (safeOfficial.tag || safeOfficial.name))
  );

  return {
    hasProfile,
    townHall: hasProfile ? townHall : null,
    heroLevels,
    readyEpics,
    mythicEquipments,
    missingEpics,
    activeUpgrades,
    underleveledDefenses,
    topMetaCombos
  };
}

/**
 * 独立构建全服大数据上下文（关闭「带入我的档案」时也能继续为军师提供最新传奇杯装备胜率参考）
 */
export function buildGlobalMetaAdvisorContext(globalMeta) {
  const safeMeta =
    globalMeta && typeof globalMeta === 'object' && !Array.isArray(globalMeta) ? globalMeta : null;
  const topMetaCombos = [];
  const metaHeroes = Array.isArray(safeMeta?.equipmentMeta?.heroes)
    ? safeMeta.equipmentMeta.heroes
    : [];
  for (const h of metaHeroes) {
    if (!h || typeof h !== 'object') continue;
    const heroName = String(h.heroFullName || h.heroName || '').trim();
    const combos = Array.isArray(h.combos) ? h.combos.slice(0, 2) : [];
    for (const c of combos) {
      if (!c || typeof c !== 'object') continue;
      const eqNames = Array.isArray(c.equipments)
        ? c.equipments.map((e) => String(e?.name || e?.nameEn || '').trim()).filter(Boolean)
        : [];
      if (!heroName || eqNames.length === 0) continue;
      topMetaCombos.push({
        hero: heroName,
        combo: eqNames.join(' + '),
        threeStarRate: toFiniteNumber(c.threeStarRate, 0),
        usageRate: toFiniteNumber(c.usageRate, 0)
      });
      if (topMetaCombos.length >= 10) break;
    }
    if (topMetaCombos.length >= 10) break;
  }

  if (topMetaCombos.length === 0) return null;
  return {
    date: String(safeMeta?.equipmentMeta?.date || '').trim(),
    overallThreeStarRate: toFiniteNumber(safeMeta?.equipmentMeta?.overallThreeStarRate, 0),
    topMetaCombos
  };
}

/**
 * 校验用户输入问题，支持空问题由有效 presetId 自动填充默认 prompt
 */
export function validateAdvisorQuestion(question, presetId = '') {
  const raw = String(question ?? '').trim();
  const presetKey = String(presetId || '').trim();

  if (!raw) {
    const preset = PRESET_MAP.get(presetKey);
    if (preset) {
      return { ok: true, text: preset.prompt, error: '' };
    }
    return {
      ok: false,
      text: '',
      error: '请输入想咨询的问题，或先点一个快捷提问场景'
    };
  }

  if (raw.length > MAX_QUESTION_LEN) {
    return {
      ok: false,
      text: raw.slice(0, MAX_QUESTION_LEN),
      error: `单次提问不能超过 ${MAX_QUESTION_LEN} 字，请精简后再发送`
    };
  }

  return { ok: true, text: raw, error: '' };
}

/**
 * 过滤并裁剪历史对话，仅保留最近 6 条 user/assistant 有效消息，每条上限 800 字
 */
export function sanitizeAdvisorHistory(messages) {
  if (!Array.isArray(messages)) return [];
  const clean = [];
  for (const item of messages) {
    if (!item || typeof item !== 'object') continue;
    if (item.failed === true) continue;
    const role = item.role;
    if (role !== 'user' && role !== 'assistant') continue;
    const content = String(item.content ?? '').trim().slice(0, MAX_HISTORY_ITEM_LEN);
    if (!content) continue;
    clean.push({ role, content });
  }
  return clean.slice(-MAX_HISTORY_ITEMS);
}

/**
 * 100% 防 XSS 回答格式化：
 * - 先对全量原文执行 escapeHtml 转义全部 < > & " '
 * - 随后仅允许将 **文本** 转为 <strong>文本</strong>，并将列表行与段落转为安全 HTML
 * - 严禁生成任何 <a>/<img>/<script> 或未转义 HTML
 */
export function formatAdvisorAnswerHtml(rawText) {
  const normalized = String(rawText ?? '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return '';

  const escaped = escapeHtml(normalized);
  const lines = escaped.split('\n');
  const blocks = [];
  let listType = '';
  let listItems = [];
  let paraLines = [];

  const flushParagraph = () => {
    if (paraLines.length === 0) return;
    blocks.push(`<p>${paraLines.join('<br>')}</p>`);
    paraLines = [];
  };

  const flushList = () => {
    if (listItems.length === 0 || !listType) return;
    blocks.push(`<${listType}>${listItems.map((item) => `<li>${item}</li>`).join('')}</${listType}>`);
    listType = '';
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }

    const ulMatch = line.match(/^(?:[-•*]|\u2022)\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      if (listType && listType !== 'ul') flushList();
      listType = 'ul';
      listItems.push(formatInlineSafe(ulMatch[1]));
      continue;
    }

    const olMatch = line.match(/^\d+[.、)]\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      if (listType && listType !== 'ol') flushList();
      listType = 'ol';
      listItems.push(formatInlineSafe(olMatch[1]));
      continue;
    }

    flushList();
    paraLines.push(formatInlineSafe(line));
  }

  flushParagraph();
  flushList();

  return blocks.join('');
}

/**
 * 获取当前登录用户今日 AI 军师配额
 */
export async function fetchAiAdvisorQuota(session, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertCloudConfig(cfg);
  const accessToken = extractAccessToken(session, '请先登录云端账号');
  const timeoutMs = Number(cfg?.quotaTimeoutMs) || QUOTA_TIMEOUT_MS;

  try {
    const { res, parsed } = await fetchJsonWithTimeout(
      `${baseUrl}/rest/v1/rpc/get_ai_advisor_quota`,
      {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: {},
        timeoutMs
      }
    );

    if (!res.ok) {
      let msg = '获取 AI 军师今日额度失败，请稍后重试';
      if (res.status === 401) {
        msg = '登录状态已过期，请重新登录';
      } else if (res.status === 404) {
        msg = '云端 AI 军师服务正在部署生效中，请稍后再试';
      } else if (parsed?.message && /[\u4e00-\u9fa5]/.test(String(parsed.message))) {
        msg = String(parsed.message);
      }
      const err = new Error(msg);
      err.status = res.status;
      err.code = parsed?.code || parsed?.error || '';
      throw err;
    }

    return normalizeQuotaPayload(parsed);
  } catch (err) {
    if (err instanceof Error && err.status) {
      throw err;
    }
    if (err?.isTimeout || err?.name === 'AbortError') {
      const timeoutErr = new Error('查询今日免费次数超时，请稍后重试');
      timeoutErr.code = 'timeout';
      throw timeoutErr;
    }
    const netErr = new Error('无法连接云端服务查询今日次数，请检查网络后重试');
    netErr.code = 'network_error';
    throw netErr;
  }
}

/**
 * 向云端 AI 军师提问（POST /functions/v1/ai-advisor，默认 28000ms 超时）
 */
export async function askAiAdvisor(session, payload = {}, cfg = CLOUD_SYNC_CONFIG) {
  const { baseUrl, anonKey } = assertCloudConfig(cfg);
  const accessToken = extractAccessToken(session, '请先登录云端账号后再向 AI 军师提问');

  const preset = String(payload?.preset || '').trim();
  const validation = validateAdvisorQuestion(payload?.question, preset);
  if (!validation.ok) {
    const err = new Error(validation.error);
    err.status = 400;
    err.code = 'invalid_question';
    throw err;
  }

  const history = sanitizeAdvisorHistory(payload?.history);
  const requestBody = {
    preset,
    question: validation.text,
    history,
    villageContext: payload?.villageContext || null,
    metaContext: payload?.metaContext || null
  };

  const timeoutMs = Number(cfg?.timeoutMs) || ADVISOR_TIMEOUT_MS;

  try {
    const { res, parsed } = await fetchJsonWithTimeout(
      `${baseUrl}/functions/v1/smart-api`,
      {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: requestBody,
        timeoutMs
      }
    );

    if (!res.ok) {
      const serverMsg =
        parsed && typeof parsed.message === 'string' && /[\u4e00-\u9fa5]/.test(parsed.message)
          ? parsed.message.trim()
          : '';
      let msg = serverMsg || `AI 军师请求失败（HTTP ${res.status}），请稍后重试`;

      if (res.status === 401) {
        msg = serverMsg || '登录状态已过期，请重新登录后再提问';
      } else if (res.status === 404) {
        msg = '云端 AI 军师服务正在部署生效中，请稍后再试';
      } else if (res.status === 429) {
        msg = serverMsg || '今日免费问军师次数已用完（北京时间 00:00 重置）';
      } else if (res.status === 503 || res.status >= 500) {
        msg = serverMsg || 'AI 军师当前繁忙，请稍后刷新剩余次数再试';
      }

      const err = new Error(msg);
      err.status = res.status;
      err.code = parsed?.error || parsed?.code || '';
      err.refunded = parsed?.refunded === true;
      err.quota = parsed?.quota ? normalizeQuotaPayload(parsed.quota) : null;
      throw err;
    }

    const answer = typeof parsed?.answer === 'string' ? parsed.answer.trim() : '';
    if (!answer) {
      const err = new Error('AI 军师未返回有效建议，请稍后再试');
      err.status = 503;
      err.code = 'empty_answer';
      err.quota = parsed?.quota ? normalizeQuotaPayload(parsed.quota) : null;
      throw err;
    }

    const followUps = Array.isArray(parsed?.followUps)
      ? parsed.followUps
          .map((q) => String(q || '').trim())
          .filter(Boolean)
          .slice(0, 4)
      : [];

    return {
      answer,
      followUps,
      model: String(parsed?.model || '').trim(),
      quota: parsed?.quota ? normalizeQuotaPayload(parsed.quota) : null
    };
  } catch (err) {
    if (err instanceof Error && err.status) {
      throw err;
    }
    if (err?.isTimeout || err?.name === 'AbortError') {
      const timeoutErr = new Error('AI 军师思考超时（28 秒），请稍后重试');
      timeoutErr.code = 'timeout';
      throw timeoutErr;
    }
    const netErr = new Error('无法连接云端 AI 军师服务，请检查网络后重试');
    netErr.code = 'network_error';
    throw netErr;
  }
}
