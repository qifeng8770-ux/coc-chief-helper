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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../web/data/official-news.json');
const NEWS_IMG_DIR = path.resolve(__dirname, '../web/assets/news');
const SUPERCELL_HOST = 'https://supercell.com';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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
  if (!remoteUrl || !/^https?:\/\//i.test(remoteUrl)) return './assets/layouts/war-grid.png';
  fs.mkdirSync(NEWS_IMG_DIR, { recursive: true });
  const safeName = String(id || 'news').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'news';
  const ext = /\.png(\?|$)/i.test(remoteUrl) ? 'png' : 'jpg';
  const filename = `${safeName}.${ext}`;
  const fullPath = path.join(NEWS_IMG_DIR, filename);

  if (fs.existsSync(fullPath) && fs.statSync(fullPath).size > 1000) {
    return `./assets/news/${filename}`;
  }

  try {
    const res = await fetch(remoteUrl, { headers: { 'User-Agent': UA } });
    if (!res.ok) return './assets/layouts/war-grid.png';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 500) return './assets/layouts/war-grid.png';
    fs.writeFileSync(fullPath, buf);
    return `./assets/news/${filename}`;
  } catch (err) {
    return './assets/layouts/war-grid.png';
  }
}

async function main() {
  // 读取已有翻译缓存，避免重复翻译旧文章
  let cacheByUrl = new Map();
  if (fs.existsSync(OUT_FILE)) {
    try {
      const old = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
      for (const item of old.items || []) {
        if (item.url && item.titleZh && item.titleZh !== item.titleEn) {
          cacheByUrl.set(item.url, item);
        }
      }
    } catch (err) {
      // 忽略旧缓存解析错误
    }
  }

  const collected = [];
  const seen = new Set();

  for (const pageUrl of PAGES) {
    try {
      const res = await fetch(pageUrl, { headers: { 'User-Agent': UA } });
      if (!res.ok) continue;
      const html = await res.text();
      for (const art of extractArticlesFromNextHtml(html)) {
        if (seen.has(art.url)) continue;
        seen.add(art.url);
        collected.push(art);
      }
    } catch (err) {
      console.warn(`[skip news page] ${pageUrl}: ${err.message}`);
    }
  }

  // 2. 补充拉取《部落冲突》官方 YouTube 频道日更动态（覆盖皮肤/挑战/新装备最新实况）
  try {
    const ytRes = await fetch(OFFICIAL_YT_FEED, { headers: { 'User-Agent': UA } });
    if (ytRes.ok) {
      const xml = await ytRes.text();
      for (const item of extractYoutubeEntriesFromXml(xml).slice(0, 8)) {
        if (seen.has(item.url)) continue;
        seen.add(item.url);
        collected.push(item);
      }
    }
  } catch (err) {
    console.warn(`[skip yt feed]: ${err.message}`);
  }

  collected.sort((a, b) => (b.publishDate || '').localeCompare(a.publishDate || ''));
  const topArticles = collected.slice(0, 16);

  const usedImgFiles = new Set();

  for (const art of topArticles) {
    const cached = cacheByUrl.get(art.url);
    if (cached) {
      art.titleZh = cached.titleZh;
      art.summaryZh = cached.summaryZh || art.summaryZh || '';
    } else {
      art.titleZh = await translateFreeToZh(art.titleEn);
      if (!art.isYoutube) {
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
    count: topArticles.length,
    items: topArticles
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
