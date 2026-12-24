#!/usr/bin/env node
/**
 * 从 Clash of Clans 官方 Fandom Wiki MediaWiki API 批量下载统一风格的真实游戏图标：
 * 1. 家乡全部兵种 / 攻城机器 / 法术 -> web/assets/units/
 * 2. 闪震计算器 11 座核心防守建筑 -> web/assets/defenses/
 * 3. 6 位家乡英雄 -> web/assets/heroes/
 * 4. 12 只战宠 -> web/assets/pets/
 * 5. 全部英雄装备（含 static_data.json 43 件 + 新上线装备）-> web/assets/equipment/
 * 内置 SHA-256 唯一性校验，彻底杜绝占位图
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UNITS_DIR = path.resolve(__dirname, '../web/assets/units');
const DEFENSES_DIR = path.resolve(__dirname, '../web/assets/defenses');
const HEROES_DIR = path.resolve(__dirname, '../web/assets/heroes');
const PETS_DIR = path.resolve(__dirname, '../web/assets/pets');
const EQUIPMENT_DIR = path.resolve(__dirname, '../web/assets/equipment');
fs.mkdirSync(UNITS_DIR, { recursive: true });
fs.mkdirSync(DEFENSES_DIR, { recursive: true });
fs.mkdirSync(HEROES_DIR, { recursive: true });
fs.mkdirSync(PETS_DIR, { recursive: true });
fs.mkdirSync(EQUIPMENT_DIR, { recursive: true });

const STATIC_DATA_URL = 'https://assets.clashk.ing/static_data.json';
const WIKI_API = 'https://clashofclans.fandom.com/api.php';
const UA = 'Mozilla/5.0';

const WIKI_FILE_OVERRIDES = {
  'P.E.K.K.A': 'File:Avatar_P.E.K.K.A.png'
};

// 仅当 Wiki 确实不存在官方小队头像/信息图/页面主图时，才允许回退到基础兵种头像
const SQUAD_FALLBACK_OVERRIDES = {
  'Barch Squad': 'File:Avatar_Barbarian.png',
  'Giant Wizard Squad': 'File:Avatar_Giant.png',
  'Wall Breaker Squad': 'File:Avatar_Wall_Breaker.png',
  'Minion Squad': 'File:Avatar_Minion.png',
  'Balloon Squad': 'File:Avatar_Balloon.png',
  'Golem Witch Squad': 'File:Avatar_Golem.png',
  'Hog Rider Squad': 'File:Avatar_Hog_Rider.png',
  'Miner Squad': 'File:Avatar_Miner.png',
  'Healer Squad': 'File:Avatar_Healer.png',
  'P.E.K.K.A Titan Squad': 'File:Avatar_P.E.K.K.A.png',
  'Dragons Squad': 'File:Avatar_Dragon.png',
  'Baby Dragon Squad': 'File:Avatar_Baby_Dragon.png'
};

// 闪震计算器 11 座核心防守建筑 Wiki 图标（优先取满级/代表级清晰外观）
const DEFENSE_ENTRIES = [
  { key: 'air_defense', name: 'Air Defense', primary: 'File:Air_Defense14.png', fallback: 'File:Air_Defense13.png' },
  { key: 'inferno', name: 'Inferno Tower', primary: 'File:Inferno_Tower10_Multi.png', fallback: 'File:Inferno_Tower9_Multi.png' },
  { key: 'scattershot', name: 'Scattershot', primary: 'File:Scattershot5.png', fallback: 'File:Scattershot4.png' },
  { key: 'firespitter', name: 'Firespitter', primary: 'File:Firespitter2.png', fallback: 'File:Firespitter1.png' },
  { key: 'super_wizard_tower', name: 'Super Wizard Tower', primary: 'File:Super_Wizard_Tower1.png', fallback: 'File:Wizard_Tower16.png' },
  { key: 'revenge_tower', name: 'Revenge Tower', primary: 'File:Revenge_Tower2_Stage3.png', fallback: 'File:Revenge_Tower1_Stage1.png' },
  { key: 'spiky_tower', name: 'Spiky Tower', primary: 'File:Spiky_Tower1.png', fallback: 'File:Spiky_Tower2.png' },
  { key: 'firecracker_tower', name: 'Firecracker Tower', primary: 'File:Firecracker_Tower1.png', fallback: 'File:Firecracker_Tower2.png' },
  { key: 'monolith', name: 'Monolith', primary: 'File:Monolith3.png', fallback: 'File:Monolith2.png' },
  { key: 'xbow', name: 'X-Bow', primary: 'File:X-Bow11_Ground.png', fallback: 'File:X-Bow10_Ground.png' },
  { key: 'air_sweeper', name: 'Air Sweeper', primary: 'File:Air_Sweeper7.png', fallback: 'File:Air_Sweeper6.png' }
];

function hasSips() {
  try {
    execFileSync('which', ['sips'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function queryWikiImageUrls(fileTitles) {
  const result = new Map();
  // 每批 15 个，使用原生管道符 | 分隔（避免 URLSearchParams 编码导致长度超限）
  for (let i = 0; i < fileTitles.length; i += 15) {
    const batch = fileTitles.slice(i, i + 15);
    const joined = batch.map((t) => encodeURIComponent(t)).join('|');
    const url = `${WIKI_API}?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=128&titles=${joined}`;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) continue;
      const data = await res.json();
      const normMap = new Map();
      for (const n of data?.query?.normalized || []) normMap.set(n.to, n.from);
      for (const page of Object.values(data?.query?.pages || {})) {
        const imgUrl = page.imageinfo?.[0]?.thumburl || page.imageinfo?.[0]?.url;
        if (!imgUrl) continue;
        const origTitle = normMap.get(page.title) || page.title;
        result.set(origTitle, imgUrl);
        result.set(page.title, imgUrl);
      }
    } catch {
      // 忽略单批异常
    }
  }
  return result;
}

async function queryWikiPageThumbs(pageTitles) {
  const result = new Map();
  for (let i = 0; i < pageTitles.length; i += 15) {
    const batch = pageTitles.slice(i, i + 15);
    const joined = batch.map((t) => encodeURIComponent(t)).join('|');
    const url = `${WIKI_API}?action=query&format=json&prop=pageimages&pithumbsize=128&titles=${joined}`;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) continue;
      const data = await res.json();
      for (const page of Object.values(data?.query?.pages || {})) {
        const imgUrl = page.thumbnail?.source;
        if (imgUrl) result.set(page.title, imgUrl);
      }
    } catch {
      // 忽略单批异常
    }
  }
  return result;
}

// static_data.json 尚未收录、但已在国际服实装并在全服配兵深链中出现的新装备补充清单
const EXTRA_EQUIPMENT_ENTRIES = [
  { shortId: 63, name: 'Blizzard Axe' }
];

async function downloadBatch(entries, outDir, useSips, maxDim = 108) {
  const allFileTitles = [
    ...new Set(entries.flatMap((e) => [e.primary, e.fallback, e.tertiary].filter(Boolean)))
  ];
  const fileUrlMap = await queryWikiImageUrls(allFileTitles);

  const missingNames = entries
    .filter((e) => !fileUrlMap.get(e.primary) && !fileUrlMap.get(e.fallback))
    .map((e) => e.name);
  const pageThumbMap = missingNames.length > 0 ? await queryWikiPageThumbs(missingNames) : new Map();

  let downloaded = 0;
  let missing = 0;
  const hashes = new Set();
  let cursor = 0;

  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (cursor < entries.length) {
        const idx = cursor;
        cursor += 1;
        const e = entries[idx];
        const imgUrl =
          fileUrlMap.get(e.primary) ||
          fileUrlMap.get(e.fallback) ||
          pageThumbMap.get(e.name) ||
          (e.tertiary ? fileUrlMap.get(e.tertiary) : undefined);
        if (!imgUrl) {
          missing += 1;
          continue;
        }
        try {
          const r = await fetch(imgUrl, { headers: { 'User-Agent': UA } });
          if (!r.ok) {
            missing += 1;
            continue;
          }
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length < 300) {
            missing += 1;
            continue;
          }
          const outFile = path.join(outDir, `${e.key}.png`);
          fs.writeFileSync(outFile, buf);
          if (useSips) {
            try {
              execFileSync('sips', ['-Z', String(maxDim), outFile], { stdio: 'ignore' });
            } catch {
              // 忽略缩放失败
            }
          }
          hashes.add(crypto.createHash('sha256').update(fs.readFileSync(outFile)).digest('hex').slice(0, 12));
          downloaded += 1;
        } catch {
          missing += 1;
        }
      }
    })
  );

  return { downloaded, unique: hashes.size, missing };
}

async function main() {
  const staticRes = await fetch(STATIC_DATA_URL, { headers: { 'User-Agent': UA } });
  if (!staticRes.ok) throw new Error(`HTTP ${staticRes.status} static_data.json`);
  const staticJson = await staticRes.json();
  const useSips = hasSips();

  const unitEntries = [];
  const seen = new Set();

  for (const t of staticJson.troops || []) {
    if (t.village !== 'home') continue;
    const shortId = Number(t._id) - 4000000;
    if (shortId < 0 || !t.name || seen.has(`u_${shortId}`)) continue;
    seen.add(`u_${shortId}`);
    const under = t.name.replace(/\s+/g, '_');
    const primary = WIKI_FILE_OVERRIDES[t.name] || `File:Avatar_${under}.png`;
    const fallback = `File:${under}_info.png`;
    const tertiary = SQUAD_FALLBACK_OVERRIDES[t.name];
    unitEntries.push({ key: `u_${shortId}`, name: t.name, primary, fallback, tertiary });
  }

  for (const s of staticJson.spells || []) {
    const shortId = Number(s._id) - 26000000;
    if (shortId < 0 || !s.name || seen.has(`s_${shortId}`)) continue;
    seen.add(`s_${shortId}`);
    const under = s.name.replace(/\s+/g, '_');
    const primary = WIKI_FILE_OVERRIDES[s.name] || `File:${under}_info.png`;
    const fallback = `File:Avatar_${under}.png`;
    unitEntries.push({ key: `s_${shortId}`, name: s.name, primary, fallback });
  }

  const heroEntries = [];
  const seenHeroes = new Set();
  for (const h of staticJson.heroes || []) {
    if (h.village !== 'home') continue;
    const shortId = Number(h._id) - 28000000;
    if (shortId < 0 || !h.name || seenHeroes.has(shortId)) continue;
    seenHeroes.add(shortId);
    const under = h.name.replace(/\s+/g, '_');
    heroEntries.push({
      key: `h_${shortId}`,
      name: h.name,
      primary: `File:Avatar_Hero_${under}.png`,
      fallback: `File:Avatar_${under}.png`,
      tertiary: `File:${under}_info.png`
    });
  }

  const petEntries = [];
  const seenPets = new Set();
  for (const p of staticJson.pets || []) {
    const shortId = Number(p._id) - 73000000;
    if (shortId < 0 || !p.name || seenPets.has(shortId)) continue;
    seenPets.add(shortId);
    const under = p.name.replace(/\s+/g, '_');
    petEntries.push({
      key: `p_${shortId}`,
      name: p.name,
      primary: `File:Avatar_${under}.png`,
      fallback: `File:${under}_info.png`,
      tertiary: `File:${under}.png`
    });
  }

  const equipmentEntries = [];
  const seenEquip = new Set();
  for (const eq of staticJson.equipment || []) {
    const shortId = Number(eq._id) - 90000000;
    if (shortId < 0 || !eq.name || seenEquip.has(shortId)) continue;
    seenEquip.add(shortId);
    const under = eq.name.replace(/\s+/g, '_');
    equipmentEntries.push({
      key: `e_${shortId}`,
      name: eq.name,
      primary: `File:${under}.png`,
      fallback: `File:Hero_Equipment_${under}.png`,
      tertiary: `File:${under}_Icon.png`
    });
  }
  for (const extra of EXTRA_EQUIPMENT_ENTRIES) {
    if (seenEquip.has(extra.shortId)) continue;
    seenEquip.add(extra.shortId);
    const under = extra.name.replace(/\s+/g, '_');
    equipmentEntries.push({
      key: `e_${extra.shortId}`,
      name: extra.name,
      primary: `File:${under}.png`,
      fallback: `File:Hero_Equipment_${under}.png`,
      tertiary: `File:${under}_Icon.png`
    });
  }

  const unitStats = await downloadBatch(unitEntries, UNITS_DIR, useSips, 108);
  const defStats = await downloadBatch(DEFENSE_ENTRIES, DEFENSES_DIR, useSips, 108);
  const heroStats = await downloadBatch(heroEntries, HEROES_DIR, useSips, 96);
  const petStats = await downloadBatch(petEntries, PETS_DIR, useSips, 96);
  const equipStats = await downloadBatch(equipmentEntries, EQUIPMENT_DIR, useSips, 96);

  console.log(
    'Unit icons:', JSON.stringify(unitStats),
    '| Defense icons:', JSON.stringify(defStats),
    '| Hero icons:', JSON.stringify(heroStats),
    '| Pet icons:', JSON.stringify(petStats),
    '| Equipment icons:', JSON.stringify(equipStats)
  );
  if (unitStats.unique < 40) {
    throw new Error(`Too few unique unit icons (${unitStats.unique})`);
  }
  if (heroStats.missing > 0 || heroStats.unique !== heroEntries.length) {
    throw new Error(`Hero icons incomplete or duplicated: ${JSON.stringify(heroStats)} (expected ${heroEntries.length})`);
  }
  if (petStats.missing > 0 || petStats.unique !== petEntries.length) {
    throw new Error(`Pet icons incomplete or duplicated: ${JSON.stringify(petStats)} (expected ${petEntries.length})`);
  }
  if (equipStats.missing > 0 || equipStats.unique !== equipmentEntries.length) {
    throw new Error(`Equipment icons incomplete or duplicated: ${JSON.stringify(equipStats)} (expected ${equipmentEntries.length})`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
