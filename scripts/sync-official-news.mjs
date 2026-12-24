#!/usr/bin/env node
/**
 * 云端同步 Supercell 《部落冲突》官方博客公告与更新新闻 + 自动中文翻译
 * - 运行于 GitHub Actions（零 Mac 负担）
 * - 默认使用免 Key 自动翻译 + COC 术语词典润色；若配置了环境变量 AI_API_KEY / AI_BASE_URL / AI_MODEL 则优先调用大模型精译
 * - 展示中文标题与中文导读，点击卡片直达 Supercell 官方原文
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBudgetedLlmClient } from './lib/free-llm.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../web/data/official-news.json');
const NEWS_IMG_DIR = path.resolve(__dirname, '../web/assets/news');
const SUPERCELL_HOST = 'https://supercell.com';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const ALLOWED_AI_IMPACT_TAGS = ['增强削弱', '白嫖福利', '版本前瞻', '官方动态'];

const PAGES = [
  'https://supercell.com/en/games/clashofclans/blog/',
  'https://supercell.com/en/games/clashofclans/blog/page/2/'
];

const OFFICIAL_YT_FEED =
  'https://www.youtube.com/feeds/videos.xml?channel_id=UCD1Em4q90ZUK2R5HKesszJg';

export function classifyNewsTag(title = '', linkUrl = '') {
  const lower = `${title} ${linkUrl}`.toLowerCase();
  if (lower.includes('release-notes') || lower.includes('patch') || lower.includes('update') || lower.includes('town hall')) {
    return { tag: '版本更新', tone: 'gold' };
  }
  if (lower.includes('balance') || lower.includes('change') || lower.includes('rework')) {
    return { tag: '平衡调整', tone: 'crimson' };
  }
  if (lower.includes('event') || lower.includes('craft') || lower.includes('season') || lower.includes('championship') || lower.includes('hunt')) {
    return { tag: '官方活动', tone: 'elixir' };
  }
  return { tag: '官方公告', tone: 'sapphire' };
}

/**
 * 部落冲突专属术语润色，修正机翻腔（如 “19号市政厅” -> “19本大本营”）
 */
export function polishCocChinese(text = '') {
  return String(text)
    .replace(/(\d+)\s*号?市政厅/g, '$1本大本营')
    .replace(/市政厅\s*(\d+)/g, '$1本大本营')
    .replace(/市政厅/g, '大本营')
    .replace(/部落战争|氏族冲突/g, '部落冲突')
    .replace(/氏族战联赛|部落战联赛/g, '部落对战联赛')
    .replace(/氏族战争|氏族战/g, '部落战')
    .replace(/氏族/g, '部落')
    .replace(/手工艺活动|工艺活动/g, '工坊锻造活动')
    .replace(/点燃熔炉|启动熔炉/g, '点燃锻造炉')
    .replace(/设备稀有度/g, '英雄装备稀有度')
    .replace(/新设备/g, '新英雄装备')
    .replace(/暴风雪斧|暴雪斧/g, '暴雪战斧')
    .replace(/全球聊天/g, '世界聊天')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractArticlesFromNextHtml(html) {
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return [];
  const data = JSON.parse(match[1]);
  const raw = data?.props?.pageProps?.articles;
  if (!Array.isArray(raw)) return [];

  return raw
    .filter((a) => a && a.title && a.linkUrl)
    .map((a) => {
      const meta = classifyNewsTag(a.title, a.linkUrl);
      const url = a.linkUrl.startsWith('http') ? a.linkUrl : `${SUPERCELL_HOST}${a.linkUrl}`;
      return {
        id: a.id || url,
        titleEn: String(a.title).trim(),
        titleZh: String(a.title).trim(),
        summaryZh: '',
        tag: meta.tag,
        tone: meta.tone,
        publishDate: String(a.publishDate || '').slice(0, 10),
        thumbnail: a.thumbnail?.imgUrl || '',
        url
      };
    });
}

export function extractYoutubeEntriesFromXml(xml) {
  const entries = [];
  const regex = /<entry>([\s\S]*?)<\/entry>/g;
  let match;
  while ((match = regex.exec(xml)) !== null) {
    const block = match[1];
    const id = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1] || '';
    const titleEn = (block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '')
      .replace(/&amp;/g, '&')
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .trim();
    const url = block.match(/<link rel="alternate" href="([^"]+)"/)?.[1] || '';
    const publishDate = (block.match(/<published>([^<]+)<\/published>/)?.[1] || '').slice(0, 10);
    const thumbnail = block.match(/<media:thumbnail url="([^"]+)"/)?.[1] || '';
    if (!titleEn || !url) continue;
    const meta = classifyNewsTag(titleEn, url);
    entries.push({
      id: `yt_${id || publishDate}`,
      titleEn,
      titleZh: titleEn,
      summaryZh: '来自《部落冲突》官方 YouTube 频道动态，点击观看官方原视频。',
      tag: meta.tag === '官方公告' ? '官方视频' : meta.tag,
      tone: meta.tone,
      publishDate,
      thumbnail,
      url,
      isYoutube: true
    });
  }
  return entries;
}

async function fetchArticleLeadEn(articleUrl) {
  try {
    const res = await fetch(articleUrl, { headers: { 'User-Agent': UA } });
    if (!res.ok) return '';
    const html = await res.text();
    const metaDesc =
      html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i)?.[1] ||
      html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i)?.[1] ||
      '';
    return metaDesc.replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').trim().slice(0, 180);
  } catch (err) {
    return '';
  }
}

async function translateViaLlm(text) {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) return '';
  const baseUrl = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.AI_MODEL || 'gpt-4o-mini';
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content: '你是《部落冲突》资深玩家，请把下面英文官方公告翻译为自然简练的简体中文（Town Hall 译为 X本大本营，Equipment 译为英雄装备，只输出译文）。'
          },
          { role: 'user', content: text }
        ]
      })
    });
    if (!res.ok) return '';
    const data = await res.json();
    return polishCocChinese(data?.choices?.[0]?.message?.content || '');
  } catch (err) {
    return '';
  }
}

async function translateFreeToZh(text) {
  if (!text || !text.trim()) return '';
  const llmOut = await translateViaLlm(text);
  if (llmOut) return llmOut;

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) return text;
    const data = await res.json();
    const translated = Array.isArray(data?.[0]) ? data[0].map((seg) => seg?.[0] || '').join('') : '';
    return translated ? polishCocChinese(translated) : text;
  } catch (err) {
    return text;
  }
}

async function downloadThumbnailLocal(remoteUrl, id) {
  const raw = String(remoteUrl || '').trim();
  if (raw.startsWith('./assets/news/')) {
    const existingLocal = path.join(NEWS_IMG_DIR, path.basename(raw));
    if (fs.existsSync(existingLocal) && fs.statSync(existingLocal).size > 500) {
      return raw;
    }
  }
  if (!raw || !/^https?:\/\//i.test(raw)) return './assets/layouts/war-grid.png';
  fs.mkdirSync(NEWS_IMG_DIR, { recursive: true });
  const safeName = String(id || 'news').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'news';
  const ext = /\.png(\?|$)/i.test(raw) ? 'png' : 'jpg';
  const filename = `${safeName}.${ext}`;
  const fullPath = path.join(NEWS_IMG_DIR, filename);

  if (fs.existsSync(fullPath) && fs.statSync(fullPath).size > 1000) {
    return `./assets/news/${filename}`;
  }

  try {
    const res = await fetch(raw, { headers: { 'User-Agent': UA } });
    if (!res.ok) return './assets/layouts/war-grid.png';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 500) return './assets/layouts/war-grid.png';
    fs.writeFileSync(fullPath, buf);
    return `./assets/news/${filename}`;
  } catch (err) {
    return './assets/layouts/war-grid.png';
  }
}

function truncateText(text = '', maxLen = 24) {
  const chars = Array.from(String(text || '').trim());
  if (chars.length <= maxLen) return chars.join('');
  return chars.slice(0, maxLen).join('');
}

function inferFallbackImpactTag(item = {}) {
  const tag = String(item.tag || '');
  const lower = `${item.titleEn || ''} ${item.url || ''}`.toLowerCase();
  if (tag === '平衡调整' || /balance|nerf|buff|rework/.test(lower)) return '增强削弱';
  if (tag === '官方活动' || /event|free|reward|gift|medal|craft|hunt|skin/.test(lower)) return '白嫖福利';
  if (tag === '版本更新' || /release-notes|update|town hall|sneak|preview|patch/.test(lower)) return '版本前瞻';
  return '官方动态';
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

function normalizeAiImpactTag(rawTag, item) {
  const t = asSafeString(rawTag).trim();
  if (ALLOWED_AI_IMPACT_TAGS.includes(t)) return t;
  if (/增强|削弱|平衡|改动/.test(t)) return '增强削弱';
  if (/福利|白嫖|活动|奖励|免费/.test(t)) return '白嫖福利';
  if (/前瞻|更新|版本|预告/.test(t)) return '版本前瞻';
  return inferFallbackImpactTag(item);
}

function normalizeNewsAiPayload(raw, item, nowIso) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const titleCleaned = truncateText(polishCocChinese(asSafeString(raw.aiTitleZh)), 24);
  const rawBullets = Array.isArray(raw.aiBullets) ? raw.aiBullets : [];
  const bullets = rawBullets
    .filter((b) => typeof b === 'string')
    .map((b) => truncateText(polishCocChinese(stripListMarkerPrefix(b)), 45))
    .filter(Boolean)
    .slice(0, 3);

  if (!titleCleaned || bullets.length === 0) return null;

  return {
    aiTitleZh: titleCleaned,
    aiBullets: bullets,
    aiImpactTag: normalizeAiImpactTag(raw.aiImpactTag, item),
    aiUpdatedAt: nowIso
  };
}

function hasValidCachedNewsAi(entry) {
  return Boolean(
    entry &&
      typeof entry.aiTitleZh === 'string' &&
      entry.aiTitleZh.trim().length > 0 &&
      Array.isArray(entry.aiBullets) &&
      entry.aiBullets.some((b) => typeof b === 'string' && b.trim().length > 0)
  );
}

function buildNewsAiPrompt(item) {
  const systemPrompt = [
    '你是《部落冲突》（Clash of Clans）资深玩家与版本情报整理员。',
    '请把下面英文/机翻官方公告整理成面向国服/国际服中文玩家的「省流精读」JSON，风格像群里老玩家说人话，禁止营销词（狂喜、炸裂、王炸、重磅、划重点）。',
    '术语要求：Town Hall 译为 X本大本营，Equipment 译为英雄装备，Clan 译为部落，CWL 译为联赛。',
    '严格只输出 JSON 对象，包含字段：',
    '- aiTitleZh: 字符串，<=24字，地道中文短标题',
    '- aiBullets: 字符串数组（1~3条），每条 <=45字，直击增强/削弱、白嫖奖励、活动/截止时间或核心玩法变动',
    '- aiImpactTag: 只能是 "增强削弱" | "白嫖福利" | "版本前瞻" | "官方动态" 之一'
  ].join('\n');

  const userPrompt = [
    `英文原标题：${item.titleEn || ''}`,
    `现有中文标题：${item.titleZh || ''}`,
    `现有摘要：${item.summaryZh || ''}`,
    `分类标签：${item.tag || ''}`,
    `发布日期：${item.publishDate || ''}`,
    `原文链接：${item.url || ''}`
  ].join('\n');

  return { systemPrompt, userPrompt };
}

/**
 * 增量用免费 LLM 为官方公告生成中文省流精读
 * - 按 id 复用 prevItems 中已有的 aiTitleZh / aiBullets / aiImpactTag / aiUpdatedAt（绝不重复调用）
 * - AI 失败时绝不覆盖旧缓存
 * - 单次运行最多补齐 maxNew 条（默认 4 条）
 */
export async function enrichNewsItemsWithAi(items, prevItems, llmClient, opts = {}) {
  const list = Array.isArray(items) ? items : [];
  const prevList = Array.isArray(prevItems)
    ? prevItems
    : Array.isArray(prevItems?.items)
      ? prevItems.items
      : [];
  const maxNew = Math.max(0, Number.isFinite(Number(opts.maxNew)) ? Number(opts.maxNew) : 4);
  const nowIso = opts.nowIso || new Date().toISOString();

  const prevById = new Map();
  for (const prev of prevList) {
    if (prev && prev.id) {
      prevById.set(prev.id, prev);
    }
  }

  const canCallLlm = Boolean(
    llmClient &&
      llmClient.configured !== false &&
      typeof llmClient.generateJson === 'function'
  );

  let llmAttempts = 0;
  const enriched = [];

  for (const rawItem of list) {
    const item = { ...rawItem };
    const cached = item.id ? prevById.get(item.id) : null;

    if (hasValidCachedNewsAi(cached)) {
      item.aiTitleZh = cached.aiTitleZh;
      item.aiBullets = cached.aiBullets.slice(0, 3);
      item.aiImpactTag = normalizeAiImpactTag(cached.aiImpactTag, item);
      if (cached.aiUpdatedAt) item.aiUpdatedAt = cached.aiUpdatedAt;
      enriched.push(item);
      continue;
    }

    // 若旧缓存仅有部分 AI 字段，先保留作为兜底，防止本次 AI 失败后丢失
    const preservePartialCachedAi = () => {
      if (!cached) return;
      if (typeof cached.aiTitleZh === 'string' && cached.aiTitleZh.trim()) {
        item.aiTitleZh = cached.aiTitleZh;
      }
      if (Array.isArray(cached.aiBullets) && cached.aiBullets.length > 0) {
        item.aiBullets = cached.aiBullets;
      }
      if (typeof cached.aiImpactTag === 'string' && cached.aiImpactTag.trim()) {
        item.aiImpactTag = normalizeAiImpactTag(cached.aiImpactTag, item);
      }
      if (cached.aiUpdatedAt) {
        item.aiUpdatedAt = cached.aiUpdatedAt;
      }
    };

    if (!canCallLlm || llmAttempts >= maxNew) {
      preservePartialCachedAi();
      enriched.push(item);
      continue;
    }

    llmAttempts += 1;
    let normalized = null;
    try {
      const { systemPrompt, userPrompt } = buildNewsAiPrompt(item);
      const aiRaw = await llmClient.generateJson({ systemPrompt, userPrompt });
      normalized = normalizeNewsAiPayload(aiRaw, item, nowIso);
    } catch (err) {
      normalized = null;
    }

    if (normalized) {
      item.aiTitleZh = normalized.aiTitleZh;
      item.aiBullets = normalized.aiBullets;
      item.aiImpactTag = normalized.aiImpactTag;
      item.aiUpdatedAt = normalized.aiUpdatedAt;
    } else {
      preservePartialCachedAi();
    }

    enriched.push(item);
  }

  return enriched;
}

/**
 * 按来源独立保底合并：若某来源（Supercell 博客或官方 YouTube 频道）本次拉取失败返回 0 条，
 * 自动保留旧缓存中该来源的历史条目，避免机房 IP 偶发被拒导致最新 12 月动态与封面图被清空。
 */
export function mergeNewsSourcesWithFallback(blogItems = [], ytItems = [], oldItems = [], maxCount = 16) {
  const safeOld = Array.isArray(oldItems) ? oldItems : [];
  const effectiveBlog =
    Array.isArray(blogItems) && blogItems.length > 0
      ? blogItems
      : safeOld.filter((x) => x && !String(x.id || '').startsWith('yt_'));
  const effectiveYt =
    Array.isArray(ytItems) && ytItems.length > 0
      ? ytItems
      : safeOld.filter((x) => x && String(x.id || '').startsWith('yt_'));

  const seen = new Set();
  const merged = [];
  for (const item of [...effectiveBlog, ...effectiveYt]) {
    if (!item || !item.url || seen.has(item.url)) continue;
    seen.add(item.url);
    merged.push({ ...item });
  }
  merged.sort((a, b) => (b.publishDate || '').localeCompare(a.publishDate || ''));
  return merged.slice(0, maxCount);
}

/**
 * 从近期官方公告与频道动态自动提炼「近期官方限时活动」（14天内），无需手工维护
 */
export function extractRecentSpecialEvents(items = [], nowIso = new Date().toISOString()) {
  const nowDateMs = Date.parse(String(nowIso).slice(0, 10));
  const maxAgeMs = 16 * 24 * 3600 * 1000;
  const eventPattern =
    /event|challenge|control|craft|hunt|goblin|boost|free|reward|clashmas|blizzard|掌控|活动|挑战|锻造|哥布林|宝石|暴雪战斧|狩猎/i;

  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || !item.id) continue;
    const pubMs = Date.parse(String(item.publishDate || '').slice(0, 10));
    if (Number.isFinite(nowDateMs) && Number.isFinite(pubMs) && nowDateMs - pubMs > maxAgeMs) {
      continue;
    }
    const hay = `${item.tag || ''} ${item.aiImpactTag || ''} ${item.titleEn || ''} ${item.titleZh || ''} ${item.aiTitleZh || ''}`;
    if (item.tag !== '官方活动' && item.aiImpactTag !== '白嫖福利' && !eventPattern.test(hay)) {
      continue;
    }
    const title = String(item.aiTitleZh || item.titleZh || item.titleEn || '').trim();
    if (!title) continue;
    const summary =
      (Array.isArray(item.aiBullets) && item.aiBullets[0]) ||
      String(item.summaryZh || '').trim() ||
      '官方近期限时活动，点击查看详情。';
    out.push({
      id: `ev_${item.id}`,
      title,
      summary,
      tag: item.aiImpactTag === '白嫖福利' ? '限时福利' : '限时活动',
      tone: item.aiImpactTag === '白嫖福利' ? 'emerald' : 'elixir',
      publishDate: String(item.publishDate || '').slice(0, 10),
      url: String(item.url || '').trim()
    });
    if (out.length >= 6) break;
  }
  return out;
}

async function main() {
  // 读取已有翻译与 AI 精读缓存，避免重复翻译和重复调 LLM
  let cacheByUrl = new Map();
  let oldItems = [];
  if (fs.existsSync(OUT_FILE)) {
    try {
      const old = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
      oldItems = Array.isArray(old.items) ? old.items : [];
      for (const item of oldItems) {
        if (item.url && item.titleZh && item.titleZh !== item.titleEn) {
          cacheByUrl.set(item.url, item);
        }
      }
    } catch (err) {
      // 忽略旧缓存解析错误
    }
  }

  const blogCollected = [];
  const ytCollected = [];
  const seenBlog = new Set();
  const seenYt = new Set();

  for (const pageUrl of PAGES) {
    try {
      const res = await fetch(pageUrl, { headers: { 'User-Agent': UA } });
      if (!res.ok) continue;
      const html = await res.text();
      for (const art of extractArticlesFromNextHtml(html)) {
        if (seenBlog.has(art.url)) continue;
        seenBlog.add(art.url);
        blogCollected.push(art);
      }
    } catch (err) {
      console.warn(`[skip news page] ${pageUrl}: ${err.message}`);
    }
  }

  // 2. 补充拉取《部落冲突》官方 YouTube 频道日更动态（覆盖皮肤/挑战/新装备最新实况）
  try {
    const ytRes = await fetch(OFFICIAL_YT_FEED, {
      headers: {
        'User-Agent': UA,
        Accept: 'application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8'
      }
    });
    if (ytRes.ok) {
      const xml = await ytRes.text();
      for (const item of extractYoutubeEntriesFromXml(xml).slice(0, 8)) {
        if (seenYt.has(item.url)) continue;
        seenYt.add(item.url);
        ytCollected.push(item);
      }
    } else {
      console.warn(`[skip yt feed] HTTP ${ytRes.status}; preserving previous yt_* cache if any.`);
    }
  } catch (err) {
    console.warn(`[skip yt feed]: ${err.message}; preserving previous yt_* cache if any.`);
  }

  const topArticles = mergeNewsSourcesWithFallback(blogCollected, ytCollected, oldItems, 16);

  // 上游全部抓取失败时直接保留已有 official-news.json 与本地封面图，绝不清空已生成的 AI 精读缓存
  if (topArticles.length === 0 && oldItems.length > 0) {
    console.warn('[sync-official-news] upstream fetch returned 0 articles; preserving existing cache & thumbnails.');
    return;
  }

  const usedImgFiles = new Set();

  for (const art of topArticles) {
    const cached = cacheByUrl.get(art.url);
    if (cached) {
      art.titleZh = cached.titleZh;
      art.summaryZh = cached.summaryZh || art.summaryZh || '';
    } else {
      art.titleZh = await translateFreeToZh(art.titleEn);
      if (!art.isYoutube && !String(art.id || '').startsWith('yt_')) {
        const leadEn = await fetchArticleLeadEn(art.url);
        if (leadEn && leadEn.toLowerCase() !== art.titleEn.toLowerCase()) {
          art.summaryZh = await translateFreeToZh(leadEn);
        }
      }
    }
    // 将海外图床封面图下载到仓库本地 web/assets/news/，确保手机国内直连秒开不裂图
    art.thumbnail = await downloadThumbnailLocal(art.thumbnail, art.id);
    if (art.thumbnail.startsWith('./assets/news/')) {
      usedImgFiles.add(path.basename(art.thumbnail));
    }
    delete art.isYoutube;
  }

  // 增量 AI 中文省流精读（无 GEMINI_API_KEY 时自动跳过，绝不阻断主同步）
  const llmClient = createBudgetedLlmClient({
    apiKey: process.env.GEMINI_API_KEY,
    baseUrl: process.env.GEMINI_BASE_URL,
    model: process.env.GEMINI_MODEL,
    maxCallsPerRun: 4
  });
  const finalArticles = await enrichNewsItemsWithAi(topArticles, oldItems, llmClient, { maxNew: 4 });
  const activeEvents = extractRecentSpecialEvents(finalArticles, new Date().toISOString());
  const llmStats = llmClient.getStats();
  if (llmStats.configured && llmStats.callsUsed > 0) {
    console.log(`[sync-official-news] AI 精读本次调用 ${llmStats.callsUsed} 次 (model=${llmStats.lastModel || 'none'})`);
  }

  // 自动清理不再使用的旧公告封面图，保持仓库轻量
  if (fs.existsSync(NEWS_IMG_DIR)) {
    for (const file of fs.readdirSync(NEWS_IMG_DIR)) {
      if (!usedImgFiles.has(file)) {
        try {
          fs.unlinkSync(path.join(NEWS_IMG_DIR, file));
        } catch (err) {
          // 忽略清理异常
        }
      }
    }
  }

  const output = {
    updatedAt: new Date().toISOString().slice(0, 10),
    source: 'Supercell 官方博客 + Clash of Clans 官方频道',
    translated: true,
    count: finalArticles.length,
    activeEvents,
    items: finalArticles
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Synced & translated ${output.items.length} official Supercell news articles -> ${OUT_FILE}`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[sync-official-news] failed:', err.message);
    process.exitCode = 1;
  });
}
