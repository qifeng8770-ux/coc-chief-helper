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

export function mergePlayerSyncResults(targets = [], fetchedMap = {}, prevPlayers = {}) {
  const prev = prevPlayers && typeof prevPlayers === 'object' ? prevPlayers : {};
  const prevByNormTag = new Map();
  for (const [k, v] of Object.entries(prev)) {
    const norm = normalizePlayerTag(v?.tag || k);
    if (norm && v && typeof v === 'object') {
      prevByNormTag.set(norm, v);
    }
  }
  const prevCount = prevByNormTag.size;

  const list = Array.isArray(targets) ? targets : [];
  if (list.length === 0) {
    return {
      shouldAbort: prevCount > 0,
      abortReason: prevCount > 0 ? 'empty_targets' : '',
      players: {},
      freshCount: 0,
      retainedCount: 0,
      failedCount: 0
    };
  }

  const fetchedByNormTag = new Map();
  const entries = fetchedMap instanceof Map ? fetchedMap.entries() : Object.entries(fetchedMap || {});
  for (const [k, v] of entries) {
    const norm = normalizePlayerTag(v?.tag || k);
    if (norm && v && typeof v === 'object') {
      fetchedByNormTag.set(norm, v);
    }
  }

  const players = {};
  let freshCount = 0;
  let retainedCount = 0;
  let failedCount = 0;

  for (const target of list) {
    const tag = normalizePlayerTag(typeof target === 'string' ? target : target?.tag || '');
    if (!tag) continue;

    const freshDoc = fetchedByNormTag.get(tag);
    if (freshDoc) {
      players[tag] = freshDoc;
      freshCount += 1;
      continue;
    }

    failedCount += 1;
    const fallbackDoc = prevByNormTag.get(tag);
    if (fallbackDoc) {
      const nextClanTag =
        typeof target === 'object' && target?.clanTag ? normalizePlayerTag(target.clanTag) : '';
      const nextClanName =
        typeof target === 'object' && target?.clanName ? String(target.clanName).trim() : '';
      players[tag] = {
        ...fallbackDoc,
        ...(nextClanTag ? { clanTag: nextClanTag } : {}),
        ...(nextClanName ? { clanName: nextClanName } : {})
      };
      retainedCount += 1;
    }
  }

  const shouldAbort = freshCount === 0 && prevCount > 0;
  return {
    shouldAbort,
    abortReason: shouldAbort ? 'zero_fresh_sync' : '',
    players,
    freshCount,
    retainedCount,
    failedCount
  };
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

export function isValidOfficialPlayerPayload(data, expectedTag = '') {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const tag = normalizePlayerTag(data.tag || '');
  if (!tag) return false;
  if (expectedTag && tag !== normalizePlayerTag(expectedTag)) return false;
  if (!(Number(data.townHallLevel) > 0)) return false;
  if (!Array.isArray(data.heroes)) return false;
  return true;
}

async function main() {
  const token = String(process.env.COC_API_TOKEN || '')
    .trim()
    .replace(/^Bearer\s+/i, '')
    .replace(/\s+/g, '');
  const apiBase = String(process.env.COC_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, '');
  const updatedAt = new Date().toISOString();
  const prevJson = readJsonSafe(OUT_FILE);
  const prevPlayers =
    prevJson?.players && typeof prevJson.players === 'object' ? prevJson.players : {};
  const prevCount = Object.keys(prevPlayers).length;

  if (!token) {
    let effectiveUpdatedAt = updatedAt;
    if (prevJson?.configured === true && Number(prevJson?.count) > 0) {
      console.log(
        `[sync-alliance-players] COC_API_TOKEN not set; preserving existing synced players (${prevJson.count}) -> ${OUT_FILE}`
      );
      return;
    }
    if (prevJson?.configured === false && prevJson?.updatedAt) {
      effectiveUpdatedAt = prevJson.updatedAt;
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

  if (targets.length === 0 && prevCount > 0) {
    console.error(
      `[sync-alliance-players] targets list is empty; refusing to overwrite existing alliance-players.json (${prevCount} players).`
    );
    process.exitCode = 1;
    return;
  }

  const fetchedMap = new Map();

  await runPool(targets, CONCURRENCY, async (target) => {
    const enc = encodeURIComponent(target.tag);
    const res = await fetchPlayerWithRetry(`${apiBase}/players/${enc}`, token, FETCH_TIMEOUT_MS);
    if (res.ok && isValidOfficialPlayerPayload(res.data, target.tag)) {
      const compact = compactOfficialPlayer(res.data, {
        clanTag: target.clanTag,
        clanName: target.clanName
      });
      if (compact.tag) {
        fetchedMap.set(compact.tag, compact);
      }
    }
  });

  const merged = mergePlayerSyncResults(targets, fetchedMap, prevPlayers);

  if (merged.shouldAbort) {
    console.error(
      `[sync-alliance-players] 0/${targets.length} players synced freshly (${merged.abortReason}); refusing to overwrite existing alliance-players.json (${prevCount} players).`
    );
    process.exitCode = 1;
    return;
  }

  const output = {
    configured: true,
    updatedAt,
    count: Object.keys(merged.players).length,
    players: merged.players
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(output)}\n`, 'utf8');
  console.log(
    `[sync-alliance-players] Synced ${output.count}/${targets.length} alliance players (fresh: ${merged.freshCount}, retained: ${merged.retainedCount}, failed: ${merged.failedCount}) -> ${OUT_FILE}`
  );
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[sync-alliance-players] failed:', err.message);
    process.exitCode = 1;
  });
}
