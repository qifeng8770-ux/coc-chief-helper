#!/usr/bin/env node
/**
 * 0 元 GitHub Actions 云端实时同步 13 个兄弟部落官方数据：
 * 1. /clans/{tag} -> 部落概况 + 全员实时捐兵/收兵/捐收比/职位/大本/奖杯
 * 2. /clans/{tag}/currentwar -> 实时部落战比分 + 未出完刀成员催刀名单
 * 3. /clans/{tag}/capitalraidseasons?limit=1 -> 周末都城突袭 6 刀出刀情况、总掠夺与预估突袭奖章
 * 输出至 web/data/alliance-live.json；未配置 COC_API_TOKEN 时优雅写入骨架并以 0 退出。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLANS_FILE = path.resolve(__dirname, '../web/data/alliance-clans.json');
const OUT_FILE = path.resolve(__dirname, '../web/data/alliance-live.json');
const DEFAULT_API_BASE = 'https://cocproxy.royaleapi.dev/v1';
const FETCH_TIMEOUT_MS = 15000;

const ROLE_LABEL_MAP = {
  leader: '首领',
  coLeader: '副首领',
  admin: '长老',
  member: '成员'
};

function round2(num) {
  return Math.round((Number(num) || 0) * 100) / 100;
}

export function normalizeClanTag(tag = '') {
  const cleaned = String(tag || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned) return '';
  return cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
}

export function transformClanProfileAndMembers(clanJson) {
  if (!clanJson || typeof clanJson !== 'object') {
    return {
      tag: '',
      name: '',
      clanLevel: 0,
      memberCount: 0,
      clanPoints: 0,
      warWins: 0,
      warWinStreak: 0,
      isWarLogPublic: false,
      warLeague: '',
      badgeUrl: '',
      totalDonations: 0,
      totalReceived: 0,
      members: []
    };
  }

  const rawMembers = Array.isArray(clanJson.memberList) ? clanJson.memberList : [];
  let totalDonations = 0;
  let totalReceived = 0;

  const members = rawMembers
    .map((m) => {
      const donations = Math.max(0, Number(m?.donations) || 0);
      const donationsReceived = Math.max(0, Number(m?.donationsReceived) || 0);
      totalDonations += donations;
      totalReceived += donationsReceived;

      const ratio =
        donationsReceived > 0
          ? round2(donations / donationsReceived)
          : donations > 0
            ? round2(donations)
            : 0;
      const ratioLabel =
        donationsReceived === 0 ? (donations > 0 ? '纯捐无收' : '0.00') : ratio.toFixed(2);
      const role = String(m?.role || 'member');

      return {
        tag: normalizeClanTag(m?.tag || ''),
        name: String(m?.name || '').trim() || '未知玩家',
        role,
        roleLabel: ROLE_LABEL_MAP[role] || '成员',
        townHallLevel: Number(m?.townHallLevel ?? m?.townhallLevel ?? 0) || 0,
        trophies: Number(m?.trophies) || 0,
        clanRank: Number(m?.clanRank) || 0,
        donations,
        donationsReceived,
        ratio,
        ratioLabel
      };
    })
    .sort((a, b) => b.donations - a.donations || b.ratio - a.ratio || a.clanRank - b.clanRank);

  return {
    tag: normalizeClanTag(clanJson.tag || ''),
    name: String(clanJson.name || '').trim(),
    clanLevel: Number(clanJson.clanLevel) || 0,
    memberCount: Number(clanJson.members ?? members.length) || members.length,
    clanPoints: Number(clanJson.clanPoints) || 0,
    warWins: Number(clanJson.warWins) || 0,
    warWinStreak: Number(clanJson.warWinStreak) || 0,
    isWarLogPublic: Boolean(clanJson.isWarLogPublic),
    warLeague: String(clanJson.warLeague?.name || '').trim(),
    badgeUrl: String(clanJson.badgeUrls?.small || clanJson.badgeUrls?.medium || '').trim(),
    totalDonations,
    totalReceived,
    members
  };
}

export function transformCurrentWar(warJson) {
  if (!warJson || typeof warJson !== 'object') {
    return {
      state: 'notInWar',
      teamSize: 0,
      attacksPerMember: 2,
      totalPossibleAttacks: 0,
      preparationStartTime: '',
      startTime: '',
      endTime: '',
      clan: null,
      opponent: null,
      unattackedMembers: []
    };
  }

  const state = String(warJson.state || 'notInWar');
  const teamSize = Math.max(0, Number(warJson.teamSize) || 0);
  const attacksPerMember = Math.max(1, Number(warJson.attacksPerMember) || 2);
  const totalPossibleAttacks = teamSize * attacksPerMember;

  if (state === 'notInWar' || state === 'private') {
    return {
      state,
      teamSize: 0,
      attacksPerMember,
      totalPossibleAttacks: 0,
      preparationStartTime: '',
      startTime: '',
      endTime: '',
      clan: null,
      opponent: null,
      unattackedMembers: []
    };
  }

  const buildSide = (side) => {
    if (!side || typeof side !== 'object') return null;
    const attacks = Math.max(0, Number(side.attacks) || 0);
    return {
      tag: normalizeClanTag(side.tag || ''),
      name: String(side.name || '').trim(),
      stars: Math.max(0, Number(side.stars) || 0),
      destructionPercentage: round2(side.destructionPercentage),
      attacks,
      remainingAttacks: Math.max(0, totalPossibleAttacks - attacks)
    };
  };

  const ownMembers = Array.isArray(warJson.clan?.members) ? warJson.clan.members : [];
  const unattackedMembers = ownMembers
    .map((m) => {
      const attacksArr = Array.isArray(m?.attacks) ? m.attacks : [];
      const attacksUsed = attacksArr.length;
      const attacksRemaining = Math.max(0, attacksPerMember - attacksUsed);
      const starsEarned = attacksArr.reduce((acc, a) => acc + (Number(a?.stars) || 0), 0);
      return {
        tag: normalizeClanTag(m?.tag || ''),
        name: String(m?.name || '').trim() || '未知玩家',
        mapPosition: Number(m?.mapPosition) || 0,
        townHallLevel: Number(m?.townhallLevel ?? m?.townHallLevel ?? 0) || 0,
        attacksUsed,
        attacksRemaining,
        starsEarned
      };
    })
    .filter((m) => m.attacksRemaining > 0)
    .sort((a, b) => a.mapPosition - b.mapPosition);

  return {
    state,
    teamSize,
    attacksPerMember,
    totalPossibleAttacks,
    preparationStartTime: String(warJson.preparationStartTime || ''),
    startTime: String(warJson.startTime || ''),
    endTime: String(warJson.endTime || ''),
    clan: buildSide(warJson.clan),
    opponent: buildSide(warJson.opponent),
    unattackedMembers
  };
}

export function transformRaidSeason(raidJson) {
  const season = Array.isArray(raidJson?.items) ? raidJson.items[0] : raidJson;
  if (!season || typeof season !== 'object' || (!season.startTime && !season.state && !season.members)) {
    return null;
  }

  const rawMembers = Array.isArray(season.members) ? season.members : [];
  const members = rawMembers
    .map((m) => {
      const attacks = Math.max(0, Number(m?.attacks) || 0);
      const attackLimit = Math.max(0, Number(m?.attackLimit ?? 5) || 0);
      const bonusAttackLimit = Math.max(0, Number(m?.bonusAttackLimit ?? 0) || 0);
      const totalAttackLimit = attackLimit + bonusAttackLimit;
      const remainingAttacks = Math.max(0, totalAttackLimit - attacks);
      const capitalResourcesLooted = Math.max(0, Number(m?.capitalResourcesLooted) || 0);
      return {
        tag: normalizeClanTag(m?.tag || ''),
        name: String(m?.name || '').trim() || '未知玩家',
        attacks,
        attackLimit,
        bonusAttackLimit,
        totalAttackLimit,
        remainingAttacks,
        capitalResourcesLooted
      };
    })
    .sort((a, b) => b.capitalResourcesLooted - a.capitalResourcesLooted || b.attacks - a.attacks);

  const offensiveReward = Math.max(0, Number(season.offensiveReward) || 0);
  const defensiveReward = Math.max(0, Number(season.defensiveReward) || 0);
  const estimatedMedals = offensiveReward * 6 + defensiveReward;

  return {
    state: String(season.state || 'ended'),
    startTime: String(season.startTime || ''),
    endTime: String(season.endTime || ''),
    capitalTotalLoot: Math.max(0, Number(season.capitalTotalLoot) || 0),
    raidsCompleted: Math.max(0, Number(season.raidsCompleted) || 0),
    totalAttacks: Math.max(0, Number(season.totalAttacks) || 0),
    enemyDistrictsDestroyed: Math.max(0, Number(season.enemyDistrictsDestroyed) || 0),
    offensiveReward,
    defensiveReward,
    estimatedMedals,
    participantCount: members.length,
    unfinishedCount: members.filter((m) => m.remainingAttacks > 0).length,
    members
  };
}

function buildSkeletonClan(entry) {
  const tag = normalizeClanTag(entry?.tag || '');
  const name = String(entry?.name || '').trim();
  return {
    tag,
    name,
    alias: name,
    clanLevel: 0,
    memberCount: 0,
    clanPoints: 0,
    warWins: 0,
    warWinStreak: 0,
    isWarLogPublic: false,
    warLeague: '',
    badgeUrl: '',
    totalDonations: 0,
    totalReceived: 0,
    members: [],
    currentWar: null,
    raidWeekend: null,
    error: ''
  };
}

async function fetchCoCApi(url, token, timeoutMs = FETCH_TIMEOUT_MS) {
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
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const allianceClans = JSON.parse(fs.readFileSync(CLANS_FILE, 'utf8'));
  const token = String(process.env.COC_API_TOKEN || '')
    .trim()
    .replace(/^Bearer\s+/i, '')
    .replace(/\s+/g, '');
  const apiBase = String(process.env.COC_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, '');
  const updatedAt = new Date().toISOString();

  if (!token) {
    const clans = {};
    for (const entry of allianceClans) {
      const skel = buildSkeletonClan(entry);
      if (skel.tag) clans[skel.tag] = skel;
    }
    let effectiveUpdatedAt = updatedAt;
    if (fs.existsSync(OUT_FILE)) {
      try {
        const prev = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
        const prevKeys = Object.keys(prev?.clans || {}).sort().join(',');
        const nextKeys = Object.keys(clans).sort().join(',');
        const sameNames = Object.keys(clans).every((k) => prev?.clans?.[k]?.name === clans[k].name);
        if (prev?.configured === false && prevKeys === nextKeys && sameNames && prev.updatedAt) {
          effectiveUpdatedAt = prev.updatedAt;
        }
      } catch {
        // 忽略旧文件解析异常
      }
    }
    const output = {
      configured: false,
      updatedAt: effectiveUpdatedAt,
      apiBase,
      clanCount: Object.keys(clans).length,
      syncedCount: 0,
      note: '尚未配置 COC_API_TOKEN（GitHub Secrets），已生成 13 个兄弟部落基础骨架；配置后将每 2 小时自动同步实时捐兵、部落战直播与周末都城 6 刀。',
      clans
    };
    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
    console.log(`[sync-alliance-live] COC_API_TOKEN not set; wrote unconfigured skeleton (${output.clanCount} clans) -> ${OUT_FILE}`);
    return;
  }

  const clans = {};
  let syncedCount = 0;

  for (const entry of allianceClans) {
    const skel = buildSkeletonClan(entry);
    const tag = skel.tag;
    if (!tag) continue;
    const enc = encodeURIComponent(tag);

    try {
      const [profileRes, warRes, raidRes] = await Promise.all([
        fetchCoCApi(`${apiBase}/clans/${enc}`, token),
        fetchCoCApi(`${apiBase}/clans/${enc}/currentwar`, token),
        fetchCoCApi(`${apiBase}/clans/${enc}/capitalraidseasons?limit=1`, token)
      ]);

      if (!profileRes.ok || !profileRes.data) {
        const reason = profileRes.data?.reason || 'fetch failed';
        const detail = profileRes.data?.message ? `: ${profileRes.data.message}` : '';
        clans[tag] = {
          ...skel,
          error: `HTTP ${profileRes.status} (${reason}${detail})`
        };
        console.warn(`[sync-alliance-live] ${entry.name} (${tag}) profile failed: HTTP ${profileRes.status} (${reason}${detail})`);
        continue;
      }

      const profile = transformClanProfileAndMembers(profileRes.data);
      let currentWar = null;
      if (warRes.ok && warRes.data) {
        currentWar = transformCurrentWar(warRes.data);
      } else if (warRes.status === 403) {
        currentWar = transformCurrentWar({ state: 'private' });
      }

      const raidWeekend = raidRes.ok && raidRes.data ? transformRaidSeason(raidRes.data) : null;

      clans[tag] = {
        ...profile,
        alias: entry.name,
        currentWar,
        raidWeekend,
        error: ''
      };
      syncedCount += 1;
    } catch (err) {
      clans[tag] = {
        ...skel,
        error: err?.name === 'AbortError' ? 'timeout' : String(err?.message || 'unknown error')
      };
      console.warn(`[sync-alliance-live] ${entry.name} (${tag}) error: ${clans[tag].error}`);
    }
  }

  const output = {
    configured: true,
    updatedAt,
    apiBase,
    clanCount: Object.keys(clans).length,
    syncedCount,
    note: `已从官方 API 自动同步 ${syncedCount}/${Object.keys(clans).length} 个兄弟部落的实时捐兵、部落战与周末都城突袭数据。`,
    clans
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`[sync-alliance-live] Synced ${syncedCount}/${output.clanCount} alliance clans -> ${OUT_FILE}`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[sync-alliance-live] failed:', err.message);
    process.exitCode = 1;
  });
}
