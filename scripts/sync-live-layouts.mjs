#!/usr/bin/env node
/**
 * 云端国际服阵型同步脚本（运行于 GitHub Actions，不驻留个人 Mac）
 * 数据源：https://clashofclans-layouts.com （实测稳定免登录，含 TH19/TH18/TH17/TH16/BH10 真机原图与官方 OpenLayout 直链）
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
  { village: 'home', townHall: 19, listPath: '/plans/th_19/', perTargetLimit: 10 },
  { village: 'home', townHall: 18, listPath: '/plans/th_18/', perTargetLimit: 8 },
  { village: 'home', townHall: 17, listPath: '/plans/th_17/', perTargetLimit: 6 },
  { village: 'home', townHall: 16, listPath: '/plans/th_16/', perTargetLimit: 4 },
  { village: 'builder', townHall: 10, listPath: '/plans/bh_10/', perTargetLimit: 4 }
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

export function extractDetailPaths(html, listPath, limit = 8) {
  const escaped = listPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`${escaped}([a-z]+_\\d+\\.html)`, 'gi');
  const seen = new Set();
  const results = [];
  let match;
  while ((match = regex.exec(html)) !== null) {
    const rel = `${listPath}${match[1]}`;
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

async function main() {
  const items = [];
  const seenUrls = new Set();

  for (const target of TARGETS) {
    try {
      const listHtml = await fetchHtml(`${BASE_HOST}${target.listPath}`);
      const detailPaths = extractDetailPaths(listHtml, target.listPath, target.perTargetLimit);

      for (const detailPath of detailPaths) {
        try {
          const detailHtml = await fetchHtml(`${BASE_HOST}${detailPath}`);
          const parsed = parseDetailPage(detailHtml, {
            village: target.village,
            townHall: target.townHall,
            detailPath
          });
          if (parsed && !seenUrls.has(parsed.copyUrl)) {
            seenUrls.add(parsed.copyUrl);
            items.push(parsed);
          }
        } catch (err) {
          console.warn(`[skip detail] ${detailPath}: ${err.message}`);
        }
      }
    } catch (err) {
      console.warn(`[skip target] ${target.listPath}: ${err.message}`);
    }
  }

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
