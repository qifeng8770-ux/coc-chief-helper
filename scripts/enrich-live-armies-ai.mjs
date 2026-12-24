#!/usr/bin/env node
/**
 * 增量使用免费 Gemini 为全服热门配兵（web/data/live-armies.json）生成实战三步打法与装备平替
 * - 仅对新上榜且缓存中不存在稳定 id 的配兵调用 LLM（单次运行上限 6 套）
 * - 自动保留当前在榜或下榜 30 天内的缓存，清理下榜超过 30 天的陈旧键
 * - 输出至 web/data/live-armies-ai.json；无 GEMINI_API_KEY 时安全跳过不报错
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBudgetedLlmClient } from './lib/free-llm.mjs';
import { polishCocChinese } from './sync-official-news.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LIVE_ARMIES_FILE = path.resolve(__dirname, '../web/data/live-armies.json');
const OUT_FILE = path.resolve(__dirname, '../web/data/live-armies-ai.json');

export const ALLOWED_ARMY_DIFFICULTIES = ['新手友好', '进阶操作', '高手向'];
const DAY_MS = 24 * 60 * 60 * 1000;

function truncateText(text = '', maxLen = 40) {
  const chars = Array.from(String(text || '').trim());
  if (chars.length <= maxLen) return chars.join('');
  return chars.slice(0, maxLen).join('');
}

function normalizeDifficulty(rawDiff, fallbackArmyDiff = '') {
  const s = String(rawDiff || '').trim();
  if (ALLOWED_ARMY_DIFFICULTIES.includes(s)) return s;
  if (/新手|入门|简单|友好|易上手/.test(s)) return '新手友好';
  if (/高手|困难|硬核|上限|复杂/.test(s)) return '高手向';
  if (/进阶|中等|中级/.test(s)) return '进阶操作';

  const fb = String(fallbackArmyDiff || '').trim();
  if (/新手|入门|简单/.test(fb)) return '新手友好';
  if (/高手|困难|硬核/.test(fb)) return '高手向';
  return '进阶操作';
}

function isValidCachedArmyAi(entry) {
  return Boolean(
    entry &&
      typeof entry === 'object' &&
      typeof entry.summaryZh === 'string' &&
      entry.summaryZh.trim().length > 0 &&
      Array.isArray(entry.steps) &&
      entry.steps.length === 3 &&
      entry.steps.every((s) => typeof s === 'string' && s.trim().length > 0) &&
      typeof entry.epicFallback === 'string' &&
      entry.epicFallback.trim().length > 0 &&
      ALLOWED_ARMY_DIFFICULTIES.includes(entry.difficulty)
  );
}

function asSafeString(val) {
  return typeof val === 'string' ? val : '';
}

function stripListMarkerPrefix(text) {
  return asSafeString(text)
    .trimStart()
    .replace(/^(?:[•·*]\s*|-(?!\d)\s*|[①-⑩]\s*(?:[.、）)\]]\s*)?|[0-9]{1,2}(?:\.(?!\d)|[、）)\]])\s*)/, '')
    .trimStart();
}

function normalizeArmyAiPayload(raw, army, nowIso) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const summaryZh = truncateText(polishCocChinese(asSafeString(raw.summaryZh)), 40);
  const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
  const steps = rawSteps
    .filter((step) => typeof step === 'string')
    .map((step) => truncateText(polishCocChinese(stripListMarkerPrefix(step)), 60))
    .filter(Boolean)
    .slice(0, 3);

  const epicFallback = truncateText(polishCocChinese(asSafeString(raw.epicFallback)), 60);
  const difficulty = normalizeDifficulty(asSafeString(raw.difficulty), army?.difficulty);

  if (!summaryZh || steps.length !== 3 || !epicFallback) {
    return null;
  }

  return {
    summaryZh,
    steps,
    epicFallback,
    difficulty,
    updatedAt: nowIso,
    lastSeenAt: nowIso.slice(0, 10)
  };
}

function formatUnitList(list) {
  if (!Array.isArray(list) || list.length === 0) return '无';
  return list.map((u) => `${u.name || ''}×${u.count ?? 1}`).join('、');
}

function buildArmyAiPrompt(army) {
  const systemPrompt = [
    '你是《部落冲突》（Clash of Clans）传奇杯与部落战配兵教练。',
    '请根据给定的配兵数据，输出一份紧凑实用的实战打法拆解 JSON，说人话、直奔实战操作，禁止营销废话。',
    '严格只输出 JSON 对象，字段如下：',
    '- summaryZh: 字符串，<=40字，一句话讲清流派核心定位与适用阵型',
    '- steps: 严格 3 条短句字符串数组，依次对应：[1]清边开局、[2]主力推进节奏、[3]法术与大守护者（咏王）无敌交法',
    '- epicFallback: 字符串，<=60字，说明缺少史诗/神话英雄装备时的平替方案（若无需史诗也请给出通用平民搭配建议）',
    '- difficulty: 严格枚举之一："新手友好" | "进阶操作" | "高手向"'
  ].join('\n');

  const userPrompt = [
    `大本营等级：${army.townHall || ''}本`,
    `配兵标题：${army.title || ''}`,
    `流派方向：${army.style || ''}（原标注难度：${army.difficulty || ''}）`,
    `核心兵种：${formatUnitList(army.troops)}`,
    `携带法术：${formatUnitList(army.spells)}`,
    `攻城机器：${army.siegeMachine || '未指定'}`,
    `援军配置：${army.ccNote || `${formatUnitList(army.ccTroops)} / ${formatUnitList(army.ccSpells)}`}`,
    `英雄与装备：${army.heroesHint || '未指定'}`,
    `所需史诗/神话装备键：${Array.isArray(army.requiredEquipments) && army.requiredEquipments.length ? army.requiredEquipments.join(', ') : '无特殊史诗硬门槛'}`,
    army.stats
      ? `全服样本：${army.stats.useCount || 0}场，登场率 ${army.stats.percentage || 0}%，均星 ${army.stats.averageStars || 0}★，均摧毁 ${army.stats.averageDestruction || 0}%`
      : ''
  ]
    .filter(Boolean)
    .join('\n');

  return { systemPrompt, userPrompt };
}

/**
 * 增量用免费 LLM 为全服热门配兵生成三步打法与装备平替
 * - 缓存命中直接保留，永不重复调用
 * - 保留在榜条目与下榜 30 天内缓存，自动清理下榜超过 30 天的陈旧键
 * - 单次运行最多补齐 maxNew 套（默认 6 套）
 */
export async function enrichArmiesWithAi(liveArmies, prevCache, llmClient, opts = {}) {
  const armyList = Array.isArray(liveArmies)
    ? liveArmies
    : Array.isArray(liveArmies?.items)
      ? liveArmies.items
      : [];
  const prevItemsObj =
    prevCache && typeof prevCache.items === 'object' && prevCache.items !== null
      ? prevCache.items
      : {};
  const maxNew = Math.max(0, Number.isFinite(Number(opts.maxNew)) ? Number(opts.maxNew) : 6);
  const retentionDays = Number.isFinite(Number(opts.retentionDays)) ? Number(opts.retentionDays) : 30;
  const nowIso = opts.nowIso || new Date().toISOString();
  const nowMs = Date.parse(nowIso);
  const retentionMs = retentionDays * DAY_MS;

  const liveIdSet = new Set(armyList.map((a) => a?.id).filter(Boolean));
  const todayDateStr = String(nowIso || '').slice(0, 10);
  const todayDateMs = Date.parse(todayDateStr);
  const nextItems = {};
  let prunedCount = 0;

  for (const [armyId, entry] of Object.entries(prevItemsObj)) {
    if (!isValidCachedArmyAi(entry)) {
      prunedCount += 1;
      continue;
    }
    if (liveIdSet.has(armyId)) {
      nextItems[armyId] = {
        ...entry,
        steps: [...entry.steps],
        lastSeenAt: todayDateStr || entry.lastSeenAt || String(entry.updatedAt || '').slice(0, 10)
      };
      continue;
    }
    const lastSeenDateStr = String(entry.lastSeenAt || entry.updatedAt || '').slice(0, 10);
    const lastSeenDateMs = Date.parse(lastSeenDateStr);
    if (
      Number.isFinite(lastSeenDateMs) &&
      Number.isFinite(todayDateMs) &&
      todayDateMs - lastSeenDateMs <= retentionMs
    ) {
      nextItems[armyId] = { ...entry, steps: [...entry.steps] };
    } else {
      prunedCount += 1;
    }
  }

  const canCallLlm = Boolean(
    llmClient &&
      llmClient.configured !== false &&
      typeof llmClient.generateJson === 'function'
  );

  let llmAttempts = 0;
  let generatedCount = 0;

  for (const army of armyList) {
    if (!army?.id || nextItems[army.id]) continue;
    if (!canCallLlm || llmAttempts >= maxNew) break;

    llmAttempts += 1;
    let normalized = null;
    try {
      const { systemPrompt, userPrompt } = buildArmyAiPrompt(army);
      const raw = await llmClient.generateJson({ systemPrompt, userPrompt });
      normalized = normalizeArmyAiPayload(raw, army, nowIso);
    } catch (err) {
      normalized = null;
    }

    if (normalized) {
      nextItems[army.id] = normalized;
      generatedCount += 1;
    }
  }

  const clientModel = llmClient?.getStats?.()?.lastModel || '';
  const hasChanges = generatedCount > 0 || prunedCount > 0;

  return {
    updatedAt: hasChanges ? nowIso : (prevCache?.updatedAt || ''),
    model: generatedCount > 0 ? (clientModel || prevCache?.model || '') : (prevCache?.model || ''),
    items: nextItems
  };
}

async function main() {
  if (!fs.existsSync(LIVE_ARMIES_FILE)) {
    console.warn(`[enrich-live-armies-ai] missing ${LIVE_ARMIES_FILE}, skipping.`);
    return;
  }

  let liveArmies;
  try {
    liveArmies = JSON.parse(fs.readFileSync(LIVE_ARMIES_FILE, 'utf8'));
  } catch (err) {
    console.warn(`[enrich-live-armies-ai] failed to parse live-armies.json: ${err.message}`);
    return;
  }

  let prevCache = { updatedAt: '', model: '', items: {} };
  if (fs.existsSync(OUT_FILE)) {
    try {
      prevCache = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
    } catch (err) {
      prevCache = { updatedAt: '', model: '', items: {} };
    }
  }

  const llmClient = createBudgetedLlmClient({
    apiKey: process.env.GEMINI_API_KEY,
    baseUrl: process.env.GEMINI_BASE_URL,
    model: process.env.GEMINI_MODEL,
    maxCallsPerRun: 6
  });

  const nextData = await enrichArmiesWithAi(liveArmies, prevCache, llmClient, { maxNew: 6 });
  const serialized = `${JSON.stringify(nextData, null, 2)}\n`;
  const prevSerialized = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : '';

  if (serialized !== prevSerialized) {
    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    fs.writeFileSync(OUT_FILE, serialized, 'utf8');
  }

  const stats = llmClient.getStats();
  console.log(
    `[enrich-live-armies-ai] cached=${Object.keys(nextData.items).length}, calls=${stats.callsUsed}, model=${nextData.model || 'none'}`
  );
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[enrich-live-armies-ai] unexpected error:', err.message);
  });
}
