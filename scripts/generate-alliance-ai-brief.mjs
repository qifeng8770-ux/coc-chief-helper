#!/usr/bin/env node
/**
 * 增量使用免费 Gemini 生成 13 盟每日战报简评 + 开战部落赛前 AI 军师提示
 * - 每日战报简评：按北京时间 YYYY-MM-DD 缓存，当天已有则跳过不重复调
 * - 赛前军师提示：仅针对 inWar / preparation 部落，按 clanTag + (startTime || preparationStartTime) 缓存，
 *   同一场部落战绝不重复生成；单次最多补 3 场，并自动清理已结束战局旧提示
 * - 输出至 web/data/alliance-ai-brief.json；无 GEMINI_API_KEY 时安全跳过不报错
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBudgetedLlmClient } from './lib/free-llm.mjs';
import { polishCocChinese } from './sync-official-news.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ALLIANCE_LIVE_FILE = path.resolve(__dirname, '../web/data/alliance-live.json');
const OUT_FILE = path.resolve(__dirname, '../web/data/alliance-ai-brief.json');

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const ACTIVE_WAR_STATES = new Set(['inWar', 'preparation']);

export function getBeijingDateStr(nowInput = new Date()) {
  const date = nowInput instanceof Date ? nowInput : new Date(nowInput);
  const ms = Number.isFinite(date.getTime()) ? date.getTime() : Date.now();
  return new Date(ms + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}

function truncateText(text = '', maxLen = 100) {
  const chars = Array.from(String(text || '').trim());
  if (chars.length <= maxLen) return chars.join('');
  return chars.slice(0, maxLen).join('');
}

function normalizeClanList(allianceLive) {
  const rawClans = allianceLive?.clans;
  if (Array.isArray(rawClans)) return rawClans.filter(Boolean);
  if (rawClans && typeof rawClans === 'object') {
    return Object.entries(rawClans)
      .filter(([, v]) => v && typeof v === 'object')
      .map(([tag, v]) => ({ ...v, tag: v.tag || tag }));
  }
  return [];
}

function asSafeString(val) {
  return typeof val === 'string' ? val : '';
}

function getWarTimeKeys(war) {
  if (!war || typeof war !== 'object') return [];
  const prep = asSafeString(war.preparationStartTime).trim();
  const start = asSafeString(war.startTime).trim();
  const keys = [];
  if (prep) keys.push(prep);
  if (start && start !== prep) keys.push(start);
  return keys;
}

function getWarCacheStartTime(war) {
  const keys = getWarTimeKeys(war);
  return keys[0] || '';
}

function isTipMatchingWar(cachedTip, war) {
  if (!isValidWarTip(cachedTip)) return false;
  const warKeys = getWarTimeKeys(war);
  if (warKeys.length === 0) return false;
  const tipKeys = [
    asSafeString(cachedTip.preparationStartTime).trim(),
    asSafeString(cachedTip.warStartTime).trim()
  ].filter(Boolean);
  if (tipKeys.length === 0) return false;
  return tipKeys.some((k) => warKeys.includes(k));
}

function isValidDailyBrief(brief) {
  return Boolean(
    brief &&
      typeof brief === 'object' &&
      typeof brief.date === 'string' &&
      brief.date.trim().length > 0 &&
      typeof brief.title === 'string' &&
      brief.title.trim().length > 0 &&
      typeof brief.content === 'string' &&
      brief.content.trim().length > 0 &&
      Array.isArray(brief.highlights) &&
      brief.highlights.length > 0
  );
}

function isValidWarTip(tip) {
  return Boolean(
    tip &&
      typeof tip === 'object' &&
      typeof tip.focusTag === 'string' &&
      tip.focusTag.trim().length > 0 &&
      typeof tip.tip === 'string' &&
      tip.tip.trim().length > 0
  );
}

export function parseCocTimeMs(raw) {
  if (!raw) return 0;
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isFinite(t) ? t : 0;
  }
  const s = String(raw).trim();
  if (!s) return 0;
  const compact = s.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.(\d{1,3}))?Z$/i);
  if (compact) {
    const [, y, mo, d, h, mi, se, ms = '000'] = compact;
    const t = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${se}.${ms.padEnd(3, '0')}Z`);
    return Number.isFinite(t) ? t : 0;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : 0;
}

export function isRaidWeekendOngoing(rw, nowMs = Date.now()) {
  if (!rw || typeof rw !== 'object' || rw.state !== 'ongoing') return false;
  const endMs = parseCocTimeMs(rw.endTime);
  if (endMs > 0) {
    // 有明确结束时间且尚未过期时，即使接口短暂 stale 也仍按进行中处理，避免突袭中途误切休赛期
    return endMs > nowMs;
  }
  return rw.stale !== true;
}

function summarizeAllianceRaidPhase(clans, nowMs = Date.now()) {
  const ongoingRaidClans = clans.filter((c) => isRaidWeekendOngoing(c?.raidWeekend, nowMs));
  const raidActive = ongoingRaidClans.length;
  const ongoingUnfinishedRaid = ongoingRaidClans.reduce(
    (sum, c) => sum + (Number(c.raidWeekend?.unfinishedCount) || 0),
    0
  );
  return {
    raidActive,
    ongoingUnfinishedRaid,
    raidPhase: raidActive > 0 ? 'ongoing' : 'off'
  };
}

function normalizeDailyBriefPayload(raw, todayBj, nowIso, raidPhase = 'off') {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const title = truncateText(polishCocChinese(asSafeString(raw.title)), 32);
  const content = truncateText(polishCocChinese(asSafeString(raw.content)), 300);
  const rawHighlights = Array.isArray(raw.highlights) ? raw.highlights : [];
  const highlights = rawHighlights
    .filter((h) => typeof h === 'string')
    .map((h) => truncateText(polishCocChinese(h.replace(/^[\s•·\-*#]+/, '')), 20))
    .filter(Boolean)
    .slice(0, 3);

  if (!title || !content || highlights.length === 0) return null;

  const copyTextRaw = polishCocChinese(asSafeString(raw.copyText).trim());
  const copyText = copyTextRaw || `【${title}】\n${content}\n要点：${highlights.join(' / ')}`;

  return {
    date: todayBj,
    raidPhase: raidPhase === 'ongoing' ? 'ongoing' : 'off',
    title,
    content,
    copyText,
    highlights,
    updatedAt: nowIso
  };
}

function normalizeWarTipPayload(raw, war, nowIso) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const focusTag = truncateText(polishCocChinese(asSafeString(raw.focusTag)), 6);
  const tip = truncateText(polishCocChinese(asSafeString(raw.tip)), 100);
  const warStartTime = getWarCacheStartTime(war);
  if (!focusTag || !tip || !warStartTime) return null;

  const prepStart = asSafeString(war?.preparationStartTime).trim();
  const battleStart = asSafeString(war?.startTime).trim();

  return {
    warStartTime: battleStart || prepStart,
    ...(prepStart ? { preparationStartTime: prepStart } : {}),
    opponentName: asSafeString(war?.opponent?.name).trim() || '对手部落',
    focusTag,
    tip,
    updatedAt: nowIso
  };
}

function buildDailyBriefPrompt(clans, allianceLive, todayBj, raidInfo) {
  const totalMembers = clans.reduce((sum, c) => sum + (Number(c.memberCount) || 0), 0);
  const totalDonations = clans.reduce((sum, c) => sum + (Number(c.totalDonations) || 0), 0);
  const topDonationClans = [...clans]
    .sort((a, b) => (Number(b.totalDonations) || 0) - (Number(a.totalDonations) || 0))
    .slice(0, 3)
    .map((c) => `${c.name}(${Number(c.totalDonations) || 0}捐)`)
    .join('、');

  const memberDir = allianceLive?.memberDirectory && typeof allianceLive.memberDirectory === 'object'
    ? Object.values(allianceLive.memberDirectory)
    : [];
  const topDonors = memberDir
    .filter((m) => m && m.name)
    .sort((a, b) => (Number(b.donations) || 0) - (Number(a.donations) || 0))
    .slice(0, 3)
    .map((m) => `${m.name}@${m.clanName}(${Number(m.donations) || 0})`)
    .join('、');

  const inWarClans = clans.filter((c) => c.currentWar?.state === 'inWar');
  const prepClans = clans.filter((c) => c.currentWar?.state === 'preparation');

  const warLines = [...inWarClans, ...prepClans].slice(0, 8).map((c) => {
    const w = c.currentWar;
    const sc = w.strengthCompare;
    const score =
      w.state === 'inWar'
        ? `${w.clan?.stars ?? 0}:${w.opponent?.stars ?? 0}星(${w.clan?.destructionPercentage ?? 0}% vs ${w.opponent?.destructionPercentage ?? 0}%)，余刀${w.clan?.remainingAttacks ?? 0}`
        : `${w.teamSize || 0}人备战`;
    const cmp = sc?.verdict ? ` | 战力:${sc.verdict}` : '';
    return `- ${c.name} vs ${w.opponent?.name || '对手'} [${w.state}] ${score}${cmp}`;
  });

  const { raidActive, ongoingUnfinishedRaid } = raidInfo || summarizeAllianceRaidPhase(clans);
  const totalSuspect = clans.reduce((sum, c) => sum + (Number(c.inactiveRadar?.suspectCount) || 0), 0);

  const systemPrompt = [
    '你是《部落冲突》13盟大管家的日常战报播报员，面向微信群/QQ群里的兄弟首领写简评。',
    '语气自然有活人味儿，像副首领在群里随口点评，禁止 AI 腔、官话套话和夸张营销词（严禁使用：狂喜、炸裂、王炸、重磅、划重点、综上所述、值得注意的是、赋能、闭环）。',
    '所有数字必须严格来自给定数据，不得编造。',
    '仅当都城突袭状态为“进行中”时，才可提醒都城未满刀；若都城处于休赛期/尚未开启，严禁催促都城出刀，也不要把上周已结束的未满刀人次当成本轮提醒。',
    '严格只输出 JSON 对象，包含字段：',
    '- title: 字符串，<=24字，带日期感或今日主题的简报标题',
    '- content: 字符串，160~280字，一段或两段紧凑活人战报，点出捐兵亮点、开战/备战焦点与都城/活跃提醒',
    '- copyText: 字符串，可直接一键复制到微信/QQ群的排版文本（含简短标题与正文）',
    '- highlights: 严格 3 条短标签数组，每条 <=16字（如 "梦回大唐捐兵领跑"）'
  ].join('\n');

  const raidLine =
    raidActive > 0
      ? `都城突袭：进行中 ${raidActive} 盟，本轮当前未满刀共 ${ongoingUnfinishedRaid} 人次；低活跃疑似脱坑共 ${totalSuspect} 人`
      : `都城突袭：当前休赛期（本轮尚未开启，严禁催促都城未满刀）；低活跃疑似脱坑共 ${totalSuspect} 人`;

  const userPrompt = [
    `北京时间日期：${todayBj}`,
    `联盟概况：共 ${clans.length} 个兄弟部落，总人数 ${totalMembers}，本季累计捐兵 ${totalDonations}`,
    `捐兵前三部落：${topDonationClans || '暂无'}`,
    `个人捐兵前三：${topDonors || '暂无'}`,
    `部落战实况：开战中 ${inWarClans.length} 盟，备战中 ${prepClans.length} 盟`,
    warLines.length ? `重点战局：\n${warLines.join('\n')}` : '当前暂无公开开战/备战战局',
    raidLine
  ].join('\n');

  return { systemPrompt, userPrompt };
}

function buildWarTipPrompt(clan) {
  const war = clan.currentWar || {};
  const sc = war.strengthCompare || null;
  const own = war.clan || {};
  const opp = war.opponent || {};

  const systemPrompt = [
    '你是《部落冲突》部落战赛前军师，根据双方纸面战力（currentWar.strengthCompare）与实时战况给出精炼可执行的打法指令。',
    '语气干练务实，禁止空话套话与夸张营销词。',
    '严格只输出 JSON 对象，包含字段：',
    '- focusTag: 字符串，<=6字战略标签（例如 "稳二争三"、"优势平推"、"防反守星"、"清残控刀"）',
    '- tip: 字符串，<=100字，严格 2 句话策略建议（第1句定调打法重心，第2句给具体出刀/补星/收尾提醒）'
  ].join('\n');

  const lines = [
    `我方部落：${clan.name || clan.tag}（${war.teamSize || 0}v${war.teamSize || 0}）`,
    `对手部落：${opp.name || '对手部落'}`,
    `当前阶段：${war.state === 'inWar' ? '战斗日进行中' : '准备日备战中'}`,
    war.state === 'inWar'
      ? `实时比分：我方 ${own.stars ?? 0}★(${own.destructionPercentage ?? 0}%，余${own.remainingAttacks ?? 0}刀) vs 对手 ${opp.stars ?? 0}★(${opp.destructionPercentage ?? 0}%，余${opp.remainingAttacks ?? 0}刀)`
      : `每人可出刀数：${war.attacksPerMember ?? 2} 刀`
  ];

  if (sc) {
    lines.push(
      `战力对比（strengthCompare）：我方19本${sc.own?.th19Count ?? 0}个/均本${sc.own?.avgTh ?? 0}/均六王总级${sc.own?.avgHeroSum ?? 0}/均满级史诗${sc.own?.avgMaxedEpics ?? 0}；对手19本${sc.opponent?.th19Count ?? 0}个/均本${sc.opponent?.avgTh ?? 0}/均六王总级${sc.opponent?.avgHeroSum ?? 0}/均满级史诗${sc.opponent?.avgMaxedEpics ?? 0}`,
      `战力差值与判词：advantage=${sc.advantage || 'even'}，${sc.verdict || ''}${sc.sampleIncomplete ? '（注：对手样本尚未完全抓齐，需谨慎评估）' : ''}`
    );
  } else {
    lines.push('战力对比：暂无详细 strengthCompare 数据，请基于人数规模与当前战况给出稳健策略。');
  }

  if (Array.isArray(war.unattackedMembers)) {
    lines.push(`当前未出满刀人数：${war.unattackedMembers.length} 人`);
  }

  return { systemPrompt, userPrompt: lines.join('\n') };
}

/**
 * 增量生成 13 盟每日简报 + 开战部落赛前军师提示
 * - dailyBrief 按北京时间 YYYY-MM-DD 缓存，当天已有直接跳过
 * - warTips 仅保留当前 inWar/preparation 战局，按 clanTag + (startTime || preparationStartTime) 缓存，单次最多补 3 场
 */
export async function generateAllianceAiBrief(allianceLive, prevBrief, llmClient, opts = {}) {
  const nowIso = opts.nowIso || new Date().toISOString();
  const todayBj = opts.todayBj || getBeijingDateStr(nowIso);
  const maxNewWarTips = Math.max(0, Number.isFinite(Number(opts.maxNewWarTips)) ? Number(opts.maxNewWarTips) : 3);

  const clans = normalizeClanList(allianceLive);
  const prevDaily = isValidDailyBrief(prevBrief?.dailyBrief) ? { ...prevBrief.dailyBrief, highlights: [...prevBrief.dailyBrief.highlights] } : null;
  const prevWarTips =
    prevBrief && typeof prevBrief.warTips === 'object' && prevBrief.warTips !== null
      ? prevBrief.warTips
      : {};

  const canCallLlm = Boolean(
    llmClient &&
      llmClient.configured !== false &&
      typeof llmClient.generateJson === 'function'
  );

  let changed = false;
  let generatedAnything = false;

  // 1. 每日战报简评（按北京时间日期 + 都城阶段 raidPhase 缓存；周五/周一 15:00 都城状态切换时同日自动刷新）
  const nowMs = parseCocTimeMs(nowIso) || Date.now();
  const raidInfo = summarizeAllianceRaidPhase(clans, nowMs);
  const prevRaidPhase =
    prevDaily && (prevDaily.raidPhase === 'ongoing' || prevDaily.raidPhase === 'off')
      ? prevDaily.raidPhase
      : null;
  let dailyBrief = prevDaily;
  const needDailyBrief =
    !prevDaily ||
    prevDaily.date !== todayBj ||
    (prevRaidPhase !== null && prevRaidPhase !== raidInfo.raidPhase) ||
    (prevRaidPhase === null && raidInfo.raidPhase === 'ongoing');
  if (needDailyBrief && canCallLlm && clans.length > 0) {
    let normalizedDaily = null;
    try {
      const { systemPrompt, userPrompt } = buildDailyBriefPrompt(clans, allianceLive, todayBj, raidInfo);
      const rawDaily = await llmClient.generateJson({ systemPrompt, userPrompt });
      normalizedDaily = normalizeDailyBriefPayload(rawDaily, todayBj, nowIso, raidInfo.raidPhase);
    } catch (err) {
      normalizedDaily = null;
    }
    if (normalizedDaily) {
      dailyBrief = normalizedDaily;
      changed = true;
      generatedAnything = true;
    }
  }

  // 2. 开战/备战部落赛前军师提示（自动清理已结束战局；活跃战局若暂时缺时间戳则保留旧缓存不重复生成；准备日->战斗日过渡0重复调用）
  const activeWarClans = clans
    .filter((c) => c?.tag && ACTIVE_WAR_STATES.has(c?.currentWar?.state))
    .sort((a, b) => {
      // 战斗日优先于准备日，有战力对比优先
      const stateScore = (c) => (c.currentWar?.state === 'inWar' ? 2 : 1);
      const cmpScore = (c) => (c.currentWar?.strengthCompare ? 1 : 0);
      return stateScore(b) - stateScore(a) || cmpScore(b) - cmpScore(a);
    });

  const nextWarTips = {};
  const needTipClans = [];

  for (const clan of activeWarClans) {
    const tag = clan.tag;
    const cachedTip = prevWarTips[tag];
    const hasTimeKeys = getWarTimeKeys(clan.currentWar).length > 0;
    if (!hasTimeKeys) {
      if (isValidWarTip(cachedTip)) {
        nextWarTips[tag] = { ...cachedTip };
      }
      continue;
    }
    if (isTipMatchingWar(cachedTip, clan.currentWar)) {
      const battleStart = asSafeString(clan.currentWar?.startTime).trim();
      const prepStart = asSafeString(clan.currentWar?.preparationStartTime).trim();
      const nextCached = { ...cachedTip };
      if (battleStart && nextCached.warStartTime !== battleStart) {
        nextCached.warStartTime = battleStart;
        changed = true;
      }
      if (prepStart && nextCached.preparationStartTime !== prepStart) {
        nextCached.preparationStartTime = prepStart;
        changed = true;
      }
      nextWarTips[tag] = nextCached;
    } else {
      needTipClans.push(clan);
    }
  }

  // 检查是否有旧战局提示被清理
  const prevKeys = Object.keys(prevWarTips);
  for (const oldKey of prevKeys) {
    if (!nextWarTips[oldKey]) {
      changed = true;
      break;
    }
  }

  let tipAttempts = 0;
  for (const clan of needTipClans) {
    if (!canCallLlm || tipAttempts >= maxNewWarTips) break;
    tipAttempts += 1;

    let normalizedTip = null;
    try {
      const { systemPrompt, userPrompt } = buildWarTipPrompt(clan);
      const rawTip = await llmClient.generateJson({ systemPrompt, userPrompt });
      normalizedTip = normalizeWarTipPayload(rawTip, clan.currentWar, nowIso);
    } catch (err) {
      normalizedTip = null;
    }

    if (normalizedTip) {
      nextWarTips[clan.tag] = normalizedTip;
      changed = true;
      generatedAnything = true;
    }
  }

  const clientModel = llmClient?.getStats?.()?.lastModel || '';

  return {
    updatedAt: changed ? nowIso : (prevBrief?.updatedAt || ''),
    model: generatedAnything ? (clientModel || prevBrief?.model || '') : (prevBrief?.model || ''),
    dailyBrief,
    warTips: nextWarTips
  };
}

async function main() {
  if (!fs.existsSync(ALLIANCE_LIVE_FILE)) {
    console.warn(`[generate-alliance-ai-brief] missing ${ALLIANCE_LIVE_FILE}, skipping.`);
    return;
  }

  let allianceLive;
  try {
    allianceLive = JSON.parse(fs.readFileSync(ALLIANCE_LIVE_FILE, 'utf8'));
  } catch (err) {
    console.warn(`[generate-alliance-ai-brief] failed to parse alliance-live.json: ${err.message}`);
    return;
  }

  let prevBrief = { updatedAt: '', model: '', dailyBrief: null, warTips: {} };
  if (fs.existsSync(OUT_FILE)) {
    try {
      prevBrief = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
    } catch (err) {
      prevBrief = { updatedAt: '', model: '', dailyBrief: null, warTips: {} };
    }
  }

  const llmClient = createBudgetedLlmClient({
    apiKey: process.env.GEMINI_API_KEY,
    baseUrl: process.env.GEMINI_BASE_URL,
    model: process.env.GEMINI_MODEL,
    maxCallsPerRun: 4
  });

  const nextData = await generateAllianceAiBrief(allianceLive, prevBrief, llmClient, {
    maxNewWarTips: 3
  });

  const serialized = `${JSON.stringify(nextData, null, 2)}\n`;
  const prevSerialized = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : '';

  if (serialized !== prevSerialized) {
    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    fs.writeFileSync(OUT_FILE, serialized, 'utf8');
  }

  const stats = llmClient.getStats();
  console.log(
    `[generate-alliance-ai-brief] daily=${nextData.dailyBrief?.date || 'none'}, warTips=${Object.keys(nextData.warTips).length}, calls=${stats.callsUsed}, model=${nextData.model || 'none'}`
  );
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[generate-alliance-ai-brief] unexpected error:', err.message);
  });
}
