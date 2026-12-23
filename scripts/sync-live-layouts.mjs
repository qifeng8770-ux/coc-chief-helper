#!/usr/bin/env node
/**
 * 云端国际服阵型同步脚本（运行于 GitHub Actions，不驻留个人 Mac）
 * 数据源：https://clashofclans-layouts.com（覆盖 TH12–TH19 全场景与 BH10，目标 100+ 套真机高清原图与官方 OpenLayout 直链）
 * 输出至：web/data/live-layouts.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../web/data/live-layouts.json');
const BASE_HOST = 'https://clashofclans-layouts.com';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const TARGETS = [
  // TH19（最新主本，全场景重点覆盖）
  { village: 'home', townHall: 19, listPath: '/plans/th_19/war/', basePrefix: '/plans/th_19/', perTargetLimit: 10 },
  { village: 'home', townHall: 19, listPath: '/plans/th_19/defence/', basePrefix: '/plans/th_19/', perTargetLimit: 10 },
  { village: 'home', townHall: 19, listPath: '/plans/th_19/farm/', basePrefix: '/plans/th_19/', perTargetLimit: 6 },
  // TH18
  { village: 'home', townHall: 18, listPath: '/plans/th_18/war/', basePrefix: '/plans/th_18/', perTargetLimit: 8 },
  { village: 'home', townHall: 18, listPath: '/plans/th_18/defence/', basePrefix: '/plans/th_18/', perTargetLimit: 8 },
  { village: 'home', townHall: 18, listPath: '/plans/th_18/farm/', basePrefix: '/plans/th_18/', perTargetLimit: 5 },
  // TH17
  { village: 'home', townHall: 17, listPath: '/plans/th_17/war/', basePrefix: '/plans/th_17/', perTargetLimit: 7 },
  { village: 'home', townHall: 17, listPath: '/plans/th_17/defence/', basePrefix: '/plans/th_17/', perTargetLimit: 6 },
  { village: 'home', townHall: 17, listPath: '/plans/th_17/farm/', basePrefix: '/plans/th_17/', perTargetLimit: 5 },
  // TH16
  { village: 'home', townHall: 16, listPath: '/plans/th_16/war/', basePrefix: '/plans/th_16/', perTargetLimit: 7 },
  { village: 'home', townHall: 16, listPath: '/plans/th_16/farm/', basePrefix: '/plans/th_16/', perTargetLimit: 5 },
  // TH15 ~ TH12
  { village: 'home', townHall: 15, listPath: '/plans/th_15/', basePrefix: '/plans/th_15/', perTargetLimit: 10 },
  { village: 'home', townHall: 14, listPath: '/plans/th_14/', basePrefix: '/plans/th_14/', perTargetLimit: 9 },
  { village: 'home', townHall: 13, listPath: '/plans/th_13/', basePrefix: '/plans/th_13/', perTargetLimit: 9 },
  { village: 'home', townHall: 12, listPath: '/plans/th_12/', basePrefix: '/plans/th_12/', perTargetLimit: 9 },
  // 夜世界 BH10
  { village: 'builder', townHall: 10, listPath: '/plans/bh_10/', basePrefix: '/plans/bh_10/', perTargetLimit: 8 }
];

const TYPE_TO_CATEGORY = {
  war: 'war',
  cwl: 'cwl',
  defence: 'trophy',
  defense: 'trophy',
  trophy: 'trophy',
  farming: 'farming',
  farm: 'farming',
  hybrid: 'trophy',
  fun: 'funny'
};

const CATEGORY_CN = {
  war: '部落战防三星阵',
  cwl: '联赛稳守阵',
  trophy: '传奇冲杯防御阵',
  farming: '护资源发育阵',
  funny: '创意整活阵'
};

export function extractDetailPaths(html, basePrefix, limit = 8) {
  const escaped = basePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`${escaped}([a-z]+_\\d+\\.html)`, 'gi');
  const seen = new Set();
  const results = [];
  let match;
  while ((match = regex.exec(html)) !== null) {
    const rel = `${basePrefix}${match[1]}`;
    if (!seen.has(rel)) {
      seen.add(rel);
      results.push(rel);
      if (results.length >= limit) break;
    }
  }
  return results;
}

export function parseDetailPage(html, { village, townHall, detailPath }) {
  const linkMatch = html.match(/https?:\/\/link\.clashofclans\.com\/[^\s"'<>]+OpenLayout[^\s"'<>]*/i);
  if (!linkMatch) return null;

  const copyUrl = linkMatch[0].replace(/&amp;/g, '&');
  const slugMatch = /\/([a-z]+)_(\d+)\.html$/i.exec(detailPath);
  const rawType = slugMatch ? slugMatch[1].toLowerCase() : 'war';
  const seqNum = slugMatch ? slugMatch[2] : '1';
  const category = TYPE_TO_CATEGORY[rawType] || 'war';

  const imgMatch =
    html.match(/\/pics\/[^\s"'<>]+\/original\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)/i) ||
    html.match(/\/pics\/[^\s"'<>]+\/preview\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)/i);

  const previewImage = imgMatch ? `${BASE_HOST}${imgMatch[0]}` : './assets/layouts/war-grid.png';
  const prefix = village === 'builder' ? 'BH' : 'TH';

  const requiredDefenses = [];
  if (village === 'home' && townHall >= 15) requiredDefenses.push('monolith', 'spell_tower');
  if (village === 'home' && townHall >= 16) requiredDefenses.push('merged_archer', 'ricochet_cannon');
  if (village === 'home' && townHall >= 17) requiredDefenses.push('firespitter', 'multi_gear_tower');
  if (village === 'home' && townHall >= 18) requiredDefenses.push('super_wizard_tower', 'revenge_tower');
  if (village === 'home' && townHall >= 19) requiredDefenses.push('spiky_tower', 'guardian_shrine');

  const tagSet = new Set([`${prefix}${townHall}`, '真机实拍']);
  if (category === 'war') tagSet.add('部落战');
  if (category === 'cwl') tagSet.add('联赛');
  if (category === 'trophy') tagSet.add('冲杯防御');
  if (category === 'farming') tagSet.add('护资源');
  if (category === 'funny') tagSet.add('整活阵');

  return {
    id: `ccl_${prefix.toLowerCase()}${townHall}_${rawType}_${seqNum}`,
    village,
    townHall,
    category,
    title: `${prefix}${townHall} ${CATEGORY_CN[category] || '高胜率阵型'} #${seqNum}`,
    author: 'clashofclans-layouts.com',
    source: 'live',
    tags: Array.from(tagSet),
    description: `国际服 ${prefix}${townHall} 真机实拍阵型（编号 #${seqNum}），点击「直达游戏导入」即可一键唤起客户端套用。`,
    copyUrl,
    previewImage,
    requiredDefenses,
    updatedAt: new Date().toISOString().slice(0, 10)
  };
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

async function runPool(tasks, concurrency = 8) {
  const results = [];
  let cursor = 0;
  async function worker() {
    while (cursor < tasks.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await tasks[idx]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
  return results;
}

async function main() {
  // 1. 并发拉取所有分类列表页
  const detailJobs = [];
  const seenDetailPaths = new Set();

  await runPool(
    TARGETS.map((target) => async () => {
      try {
        const listHtml = await fetchHtml(`${BASE_HOST}${target.listPath}`);
        const detailPaths = extractDetailPaths(
          listHtml,
          target.basePrefix || target.listPath,
          target.perTargetLimit
        );
        for (const dp of detailPaths) {
          if (!seenDetailPaths.has(dp)) {
            seenDetailPaths.add(dp);
            detailJobs.push({ village: target.village, townHall: target.townHall, detailPath: dp });
          }
        }
      } catch (err) {
        console.warn(`[skip list] ${target.listPath}: ${err.message}`);
      }
    }),
    6
  );

  // 2. 并发拉取所有详情页提取真图与官方直链
  const rawItems = await runPool(
    detailJobs.map((job) => async () => {
      try {
        const detailHtml = await fetchHtml(`${BASE_HOST}${job.detailPath}`);
        return parseDetailPage(detailHtml, job);
      } catch (err) {
        console.warn(`[skip detail] ${job.detailPath}: ${err.message}`);
        return null;
      }
    }),
    8
  );

  const items = [];
  const seenUrls = new Set();
  for (const item of rawItems) {
    if (!item || seenUrls.has(item.copyUrl)) continue;
    seenUrls.add(item.copyUrl);
    items.push(item);
  }

  // 家乡大本倒序（TH19 在最前），夜世界排在后面
  items.sort((a, b) => {
    if (a.village !== b.village) return a.village === 'home' ? -1 : 1;
    return b.townHall - a.townHall;
  });

  const output = {
    updatedAt: new Date().toISOString().slice(0, 10),
    source: 'clashofclans-layouts.com',
    count: items.length,
    items
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Synced ${items.length} real layouts -> ${OUT_FILE}`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[sync-live-layouts] failed:', err.message);
    process.exitCode = 1;
  });
}
