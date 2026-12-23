#!/usr/bin/env node
/**
 * 云端同步 Supercell 《部落冲突》官方博客公告与更新新闻（运行于 GitHub Actions，不驻留个人 Mac）
 * 数据源：https://supercell.com/en/games/clashofclans/blog/ （第 1~2 页 __NEXT_DATA__ 结构化官方文章）
 * 输出至：web/data/official-news.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../web/data/official-news.json');
const SUPERCELL_HOST = 'https://supercell.com';
const PAGES = [
  'https://supercell.com/en/games/clashofclans/blog/',
  'https://supercell.com/en/games/clashofclans/blog/page/2/'
];

export function classifyNewsTag(title = '', linkUrl = '') {
  const lower = `${title} ${linkUrl}`.toLowerCase();
  if (lower.includes('release-notes') || lower.includes('patch') || lower.includes('update') || lower.includes('town hall')) {
    return { tag: '版本更新', tone: 'gold' };
  }
  if (lower.includes('balance') || lower.includes('change') || lower.includes('rework')) {
    return { tag: '平衡调整', tone: 'crimson' };
  }
  if (lower.includes('event') || lower.includes('craft') || lower.includes('season') || lower.includes('championship')) {
    return { tag: '官方活动', tone: 'elixir' };
  }
  return { tag: '官方公告', tone: 'sapphire' };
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
        title: String(a.title).trim(),
        tag: meta.tag,
        tone: meta.tone,
        publishDate: String(a.publishDate || '').slice(0, 10),
        thumbnail: a.thumbnail?.imgUrl || '',
        url
      };
    });
}

async function main() {
  const collected = [];
  const seen = new Set();

  for (const pageUrl of PAGES) {
    try {
      const res = await fetch(pageUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
        }
      });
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

  collected.sort((a, b) => (b.publishDate || '').localeCompare(a.publishDate || ''));

  const output = {
    updatedAt: new Date().toISOString().slice(0, 10),
    source: 'supercell.com/en/games/clashofclans/blog',
    count: collected.length,
    items: collected.slice(0, 15)
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Synced ${output.items.length} official Supercell news articles -> ${OUT_FILE}`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[sync-official-news] failed:', err.message);
    process.exitCode = 1;
  });
}
