#!/usr/bin/env node
/**
 * 每 6 小时自动同步 13 个兄弟部落 600+ 成员官方六王与装备档案（供「免导 JSON 同步装备」使用）
 * 1. 读取 web/data/alliance-live.json 中全 13 盟现役成员标签
 * 2. 有 COC_API_TOKEN 时以并发 10 + 单次 10s 超时批量拉取 /v1/players/{tag}
 * 3. 写出精简档案至 web/data/alliance-players.json；无 Token 时保留已有同步数据或写出 configured: false 骨架并以 0 退出
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LIVE_FILE = path.resolve(__dirname, '../web/data/alliance-live.json');
const OUT_FILE = path.resolve(__dirname, '../web/data/alliance-players.json');
const DEFAULT_API_BASE = 'https://cocproxy.royaleapi.dev/v1';
const CONCURRENCY = 10;
const FETCH_TIMEOUT_MS = 10000;

const BUILDER_HERO_NAMES = new Set(['Battle Machine', 'Battle Copter']);

export function normalizePlayerTag(tag = '') {
  const cleaned = String(tag || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned) return '';
  return cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
}

export function compactOfficialPlayer(playerJson, clanMeta = {}) {
  const p = playerJson && typeof playerJson === 'object' ? playerJson : {};
  const meta = clanMeta && typeof clanMeta === 'object' ? clanMeta : {};

  const tag = normalizePlayerTag(p.tag || '');
  const name = String(p.name || '').trim() || '未知玩家';
  const clanTag = normalizePlayerTag(meta.clanTag || meta.tag || p.clan?.tag || '');
  const clanName = String(meta.clanName || meta.name || p.clan?.name || '').trim();

  const rawHeroes = Array.isArray(p.heroes) ? p.heroes : [];
  const heroes = rawHeroes
    .filter((h) => {
      if (!h || typeof h !== 'object') return false;
      const hName = String(h.name || '').trim();
      if (!hName || BUILDER_HERO_NAMES.has(hName)) return false;
      return !h.village || h.village === 'home';
    })
    .map((h) => ({
      name: String(h.name || '').trim(),
      level: Math.max(0, Number(h.level) || 0),
      maxLevel: Math.max(0, Number(h.maxLevel) || 0)
    }));

  const rawEquipment = Array.isArray(p.heroEquipment)
    ? p.heroEquipment
    : Array.isArray(p.equipment)
      ? p.equipment
      : [];
  const equipment = rawEquipment
    .filter((e) => {
      if (!e || typeof e !== 'object') return false;
      const eName = String(e.name || '').trim();
      if (!eName) return false;
      return !e.village || e.village === 'home';
    })
    .map((e) => ({
      name: String(e.name || '').trim(),
      level: Math.max(0, Number(e.level) || 0),
      maxLevel: Math.max(0, Number(e.maxLevel) || 0)
    }));

  let lightning = 0;
  let earthquake = 0;
  if (Array.isArray(p.spells)) {
    for (const s of p.spells) {
      if (!s || typeof s !== 'object') continue;
      if (s.village && s.village !== 'home') continue;
      const sName = String(s.name || '').trim().toLowerCase();
      if (sName === 'lightning spell') {
        lightning = Math.max(0, Number(s.level) || 0);
      } else if (sName === 'earthquake spell') {
        earthquake = Math.max(0, Number(s.level) || 0);
      }
    }
  } else if (p.spells && typeof p.spells === 'object') {
    lightning = Math.max(0, Number(p.spells.lightning) || 0);
    earthquake = Math.max(0, Number(p.spells.earthquake) || 0);
  }

  return {
    tag,
    name,
    clanTag,
    clanName,
    th: Math.max(0, Number(p.townHallLevel ?? p.th ?? 0) || 0),
    expLevel: Math.max(0, Number(p.expLevel) || 0),
    trophies: Math.max(0, Number(p.trophies) || 0),
    bestTrophies: Math.max(0, Number(p.bestTrophies) || 0),
    warStars: Math.max(0, Number(p.warStars) || 0),
    donations: Math.max(0, Number(p.donations) || 0),
    donationsReceived: Math.max(0, Number(p.donationsReceived) || 0),
    heroes,
    equipment,
    spells: {
      lightning,
      earthquake
    }
  };
}

function collectAllianceTargets(liveData) {
  const targets = new Map();
  const clans = liveData?.clans && typeof liveData.clans === 'object' ? liveData.clans : {};

  for (const [rawClanTag, clan] of Object.entries(clans)) {
    const clanTag = normalizePlayerTag(clan?.tag || rawClanTag);
    const clanName = String(clan?.name || clan?.alias || '').trim();
    const members = Array.isArray(clan?.members) ? clan.members : [];
    for (const m of members) {
      const tag = normalizePlayerTag(m?.tag || '');
      if (!tag || targets.has(tag)) continue;
      targets.set(tag, { tag, clanTag, clanName });
    }
  }

  if (targets.size === 0 && liveData?.memberDirectory && typeof liveData.memberDirectory === 'object') {
    for (const [rawTag, info] of Object.entries(liveData.memberDirectory)) {
      const tag = normalizePlayerTag(rawTag);
      if (!tag || targets.has(tag)) continue;
      targets.set(tag, {
        tag,
        clanTag: normalizePlayerTag(info?.clanTag || ''),
        clanName: String(info?.clanName || '').trim()
      });
    }
  }

  return Array.from(targets.values());
}

async function fetchPlayerWithRetry(url, token, timeoutMs = FETCH_TIMEOUT_MS) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`
        },
        signal: controller.signal
      });
      if (res.status === 429 && attempt === 0) {
        clearTimeout(timer);
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }
      return { ok: res.ok, status: res.status, data };
    } catch (err) {
      if (attempt === 1) {
        return { ok: false, status: 0, data: null, error: err?.name === 'AbortError' ? 'timeout' : String(err?.message || 'error') };
      }
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, status: 0, data: null };
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, () => next());
  await Promise.all(workers);
  return results;
}

async function main() {
  const token = String(process.env.COC_API_TOKEN || '')
    .trim()
    .replace(/^Bearer\s+/i, '')
    .replace(/\s+/g, '');
  const apiBase = String(process.env.COC_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, '');
  const updatedAt = new Date().toISOString();

  if (!token) {
    let effectiveUpdatedAt = updatedAt;
    if (fs.existsSync(OUT_FILE)) {
      try {
        const prev = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
        if (prev?.configured === true && Number(prev?.count) > 0) {
          console.log(`[sync-alliance-players] COC_API_TOKEN not set; preserving existing synced players (${prev.count}) -> ${OUT_FILE}`);
          return;
        }
        if (prev?.configured === false && prev?.updatedAt) {
          effectiveUpdatedAt = prev.updatedAt;
        }
      } catch {
        // ignore corrupted previous file
      }
    }
    const skeleton = {
      configured: false,
      updatedAt: effectiveUpdatedAt,
      count: 0,
      players: {}
    };
    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    fs.writeFileSync(OUT_FILE, `${JSON.stringify(skeleton, null, 2)}\n`, 'utf8');
    console.log(`[sync-alliance-players] COC_API_TOKEN not set; wrote unconfigured skeleton -> ${OUT_FILE}`);
    return;
  }

  if (!fs.existsSync(LIVE_FILE)) {
    throw new Error(`Missing ${LIVE_FILE}; please run sync-alliance-live.mjs first.`);
  }

  const liveData = JSON.parse(fs.readFileSync(LIVE_FILE, 'utf8'));
  const targets = collectAllianceTargets(liveData);
  const players = {};
  let failedCount = 0;

  await runPool(targets, CONCURRENCY, async (target) => {
    const enc = encodeURIComponent(target.tag);
    const res = await fetchPlayerWithRetry(`${apiBase}/players/${enc}`, token, FETCH_TIMEOUT_MS);
    if (res.ok && res.data && res.data.tag) {
      const compact = compactOfficialPlayer(res.data, {
        clanTag: target.clanTag,
        clanName: target.clanName
      });
      if (compact.tag) {
        players[compact.tag] = compact;
        return;
      }
    }
    failedCount += 1;
  });

  const output = {
    configured: true,
    updatedAt,
    count: Object.keys(players).length,
    players
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(output)}\n`, 'utf8');
  console.log(
    `[sync-alliance-players] Synced ${output.count}/${targets.length} alliance players (failed: ${failedCount}) -> ${OUT_FILE}`
  );
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[sync-alliance-players] failed:', err.message);
    process.exitCode = 1;
  });
}
