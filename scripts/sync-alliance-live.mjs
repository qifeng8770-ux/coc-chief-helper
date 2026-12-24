#!/usr/bin/env node
/**
 * 0 元 GitHub Actions 云端实时同步 13 个兄弟部落官方数据：
 * 1. /clans/{tag} -> 部落概况 + 全员实时捐兵/收兵/捐收比/职位/大本/奖杯
 * 2. /clans/{tag}/currentwar -> 实时部落战比分 + 未出完刀成员催刀名单 + 赛前敌我实力透视
 * 3. /clans/{tag}/capitalraidseasons?limit=1 -> 周末都城突袭 6 刀出刀情况、总掠夺与预估突袭奖章
 * 4. 聚合全 13 盟友军索引（memberDirectory）+ 最近 10 天轻量历史快照（alliance-history.json）+ 7 天死鱼雷达（inactiveRadar）
 * 输出至 web/data/alliance-live.json 与 web/data/alliance-history.json；未配置 COC_API_TOKEN 时保留已有同步数据并补全派生索引，若无历史数据则优雅写入骨架并以 0 退出。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLANS_FILE = path.resolve(__dirname, '../web/data/alliance-clans.json');
const OUT_FILE = path.resolve(__dirname, '../web/data/alliance-live.json');
const HISTORY_FILE = path.resolve(__dirname, '../web/data/alliance-history.json');
const DEFAULT_API_BASE = 'https://cocproxy.royaleapi.dev/v1';
const FETCH_TIMEOUT_MS = 15000;
const PLAYER_FETCH_TIMEOUT_MS = 10000;
const WAR_STRENGTH_CONCURRENCY = 8;
const WAR_STRENGTH_MAX_SAMPLE = 25;
const MAX_HISTORY_DAYS = 10;

const ROLE_LABEL_MAP = {
  leader: '首领',
  coLeader: '副首领',
  admin: '长老',
  member: '成员'
};

const BUILDER_HERO_NAMES = new Set(['Battle Machine', 'Battle Copter']);
const RADAR_STATUS_ORDER = { suspect: 0, watch: 1, active: 2 };

function round1(num) {
  return Math.round((Number(num) || 0) * 10) / 10;
}

function round2(num) {
  return Math.round((Number(num) || 0) * 100) / 100;
}

function isIsoDateString(val) {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function diffUtcDays(earlierDate, laterDate) {
  if (!isIsoDateString(earlierDate) || !isIsoDateString(laterDate)) return 0;
  const ms = Date.parse(`${laterDate}T00:00:00Z`) - Date.parse(`${earlierDate}T00:00:00Z`);
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.round(ms / 86400000));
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
      unattackedMembers: [],
      strengthCompare: null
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
      unattackedMembers: [],
      strengthCompare: null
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
    unattackedMembers,
    strengthCompare: null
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

export function buildMemberDirectory(clansMap = {}) {
  const directory = {};
  if (!clansMap || typeof clansMap !== 'object') return directory;

  for (const [rawClanTag, clan] of Object.entries(clansMap)) {
    if (!clan || typeof clan !== 'object') continue;
    const clanTag = normalizeClanTag(clan.tag || rawClanTag);
    const clanName = String(clan.name || clan.alias || '').trim();
    const members = Array.isArray(clan.members) ? clan.members : [];
    for (const m of members) {
      const playerTag = normalizeClanTag(m?.tag || '');
      if (!playerTag) continue;
      directory[playerTag] = {
        name: String(m?.name || '').trim() || '未知玩家',
        clanTag,
        clanName,
        th: Math.max(0, Number(m?.townHallLevel ?? m?.th ?? 0) || 0),
        roleLabel: String(m?.roleLabel || ROLE_LABEL_MAP[m?.role] || '成员'),
        donations: Math.max(0, Number(m?.donations) || 0)
      };
    }
  }

  return directory;
}

export function updateHistorySnapshots(
  prevHistory,
  clansMap,
  todayDate = new Date().toISOString().slice(0, 10)
) {
  const effectiveDate = isIsoDateString(todayDate) ? todayDate : new Date().toISOString().slice(0, 10);
  const byDate = new Map();

  const prevDays = Array.isArray(prevHistory?.days) ? prevHistory.days : [];
  for (const day of prevDays) {
    if (!day || !isIsoDateString(day.date)) continue;
    byDate.set(day.date, {
      date: day.date,
      clans: day.clans && typeof day.clans === 'object' ? { ...day.clans } : {}
    });
  }

  const existingTodayClans = byDate.get(effectiveDate)?.clans || {};
  const todayClans = { ...existingTodayClans };

  for (const [rawClanTag, clan] of Object.entries(clansMap || {})) {
    if (!clan || typeof clan !== 'object') continue;
    if (clan.stale) continue;
    const clanTag = normalizeClanTag(clan.tag || rawClanTag);
    if (!clanTag) continue;
    const members = Array.isArray(clan.members) ? clan.members : [];
    if (members.length === 0) continue;

    const memberSnap = {};
    for (const m of members) {
      const mTag = normalizeClanTag(m?.tag || '');
      if (!mTag) continue;
      memberSnap[mTag] = {
        d: Math.max(0, Number(m?.donations) || 0),
        r: Math.max(0, Number(m?.donationsReceived) || 0),
        t: Number(m?.trophies) || 0
      };
    }
    todayClans[clanTag] = memberSnap;
  }

  byDate.set(effectiveDate, {
    date: effectiveDate,
    clans: todayClans
  });

  const days = Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-MAX_HISTORY_DAYS);

  return {
    updatedAt: new Date().toISOString(),
    days
  };
}

export function computeInactiveRadar(
  members = [],
  raidWeekend = null,
  historyDays = [],
  clanTag = '',
  todayDate = null
) {
  const normClanTag = normalizeClanTag(clanTag);
  const list = Array.isArray(members) ? members : [];

  const hasRaidData = Boolean(
    raidWeekend && !raidWeekend.stale && Array.isArray(raidWeekend.members) && raidWeekend.members.length > 0
  );
  const raidAttackMap = new Map();
  const raidMembers = hasRaidData ? raidWeekend.members : [];
  for (const rm of raidMembers) {
    const mTag = normalizeClanTag(rm?.tag || '');
    if (!mTag) continue;
    raidAttackMap.set(mTag, Math.max(0, Number(rm?.attacks) || 0));
  }

  const clanHistory = (Array.isArray(historyDays) ? historyDays : [])
    .filter((entry) => {
      if (!entry || !isIsoDateString(entry.date)) return false;
      const snap = entry.clans?.[normClanTag];
      return snap && typeof snap === 'object' && Object.keys(snap).length > 0;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const latestDate = isIsoDateString(todayDate)
    ? todayDate
    : clanHistory.length > 0
      ? clanHistory[clanHistory.length - 1].date
      : '';

  let baselineEntry = null;
  let compareDays = 0;
  let compareDate = '';

  if (clanHistory.length > 0 && latestDate) {
    const earlier = clanHistory.filter((entry) => entry.date < latestDate);
    if (earlier.length > 0) {
      let best = earlier[0];
      let bestDiff = diffUtcDays(best.date, latestDate);
      let bestDist = Math.abs(bestDiff - 7);
      for (const candidate of earlier.slice(1)) {
        const diff = diffUtcDays(candidate.date, latestDate);
        const dist = Math.abs(diff - 7);
        if (dist < bestDist || (dist === bestDist && diff > bestDiff)) {
          best = candidate;
          bestDiff = diff;
          bestDist = dist;
        }
      }
      baselineEntry = best;
      compareDays = bestDiff;
      compareDate = best.date;
    } else {
      // 仅含当日首份基线快照，尚无跨日对比
      compareDays = 0;
      compareDate = clanHistory[0].date;
    }
  }

  const baselineMap = compareDays >= 1 && baselineEntry ? baselineEntry.clans[normClanTag] : null;
  let suspectCount = 0;
  let watchCount = 0;

  const rows = list
    .map((m) => {
      const tag = normalizeClanTag(m?.tag || '');
      const name = String(m?.name || '').trim() || '未知玩家';
      const roleLabel = String(m?.roleLabel || ROLE_LABEL_MAP[m?.role] || '成员');
      const townHallLevel = Math.max(0, Number(m?.townHallLevel ?? m?.th ?? 0) || 0);
      const donations = Math.max(0, Number(m?.donations) || 0);
      const donationsReceived = Math.max(0, Number(m?.donationsReceived) || 0);
      const trophies = Number(m?.trophies) || 0;
      const raidAttacks = hasRaidData ? raidAttackMap.get(tag) || 0 : 0;

      const base = baselineMap && tag ? baselineMap[tag] : null;
      const hasBaseline = Boolean(base && compareDays >= 1);
      const deltaDonations = hasBaseline ? donations - (Number(base.d) || 0) : null;
      const deltaReceived = hasBaseline ? donationsReceived - (Number(base.r) || 0) : null;
      const deltaTrophies = hasBaseline ? trophies - (Number(base.t) || 0) : null;
      const rowCompareDays = hasBaseline ? compareDays : 0;
      const seasonReset = hasBaseline && (deltaDonations < 0 || deltaReceived < 0);

      let status = 'active';
      let statusLabel = '活跃';
      let reason = '';

      if (seasonReset) {
        if (donations > 0 || donationsReceived > 0 || (hasRaidData && raidAttacks > 0)) {
          status = 'active';
          statusLabel = '活跃';
          reason = '新赛季活跃';
        } else if (deltaTrophies === 0) {
          status = 'watch';
          statusLabel = '待观察';
          reason = '换季后暂无新动静';
          watchCount += 1;
        } else {
          status = 'active';
          statusLabel = '活跃';
          reason = `近${compareDays}天杯数 ${deltaTrophies > 0 ? `+${deltaTrophies}` : deltaTrophies}`;
        }
      } else if (
        hasBaseline &&
        compareDays >= 3 &&
        hasRaidData &&
        deltaDonations === 0 &&
        deltaReceived === 0 &&
        deltaTrophies === 0 &&
        raidAttacks === 0
      ) {
        status = 'suspect';
        statusLabel = '疑似死鱼';
        reason = `近${compareDays}天零捐零收零突袭且杯数未动`;
        suspectCount += 1;
      } else if (
        hasBaseline &&
        deltaDonations === 0 &&
        deltaReceived === 0 &&
        deltaTrophies === 0 &&
        (!hasRaidData || raidAttacks === 0)
      ) {
        status = 'watch';
        statusLabel = '待观察';
        if (compareDays < 3 && !hasRaidData) {
          reason = '基线不足3天且缺少突袭记录，暂观察';
        } else if (compareDays < 3) {
          reason = '基线不足3天，暂观察';
        } else {
          reason = '缺少突袭记录，暂观察';
        }
        watchCount += 1;
      } else if (!hasBaseline && donations === 0 && donationsReceived === 0 && (!hasRaidData || raidAttacks === 0)) {
        status = 'watch';
        statusLabel = '待观察';
        reason = hasRaidData ? '本季零捐零收且未打都城' : '本季零捐零收（缺少突袭记录，暂观察）';
        watchCount += 1;
      } else {
        status = 'active';
        statusLabel = '活跃';
        if (hasRaidData && raidAttacks > 0) {
          reason = `都城突袭已出 ${raidAttacks} 刀`;
        } else if (hasBaseline && deltaDonations > 0) {
          reason = `近${compareDays}天捐兵 +${deltaDonations}`;
        } else if (hasBaseline && deltaReceived > 0) {
          reason = `近${compareDays}天收兵 +${deltaReceived}`;
        } else if (donations > 0) {
          reason = `本季捐兵 ${donations}`;
        } else if (donationsReceived > 0) {
          reason = `本季收兵 ${donationsReceived}`;
        } else if (hasBaseline && deltaTrophies !== 0) {
          reason = `近${compareDays}天杯数 ${deltaTrophies > 0 ? `+${deltaTrophies}` : deltaTrophies}`;
        } else {
          reason = '近期活跃';
        }
      }

      return {
        tag,
        name,
        roleLabel,
        townHallLevel,
        donations,
        donationsReceived,
        raidAttacks,
        deltaDonations,
        deltaReceived,
        deltaTrophies,
        compareDays: rowCompareDays,
        status,
        statusLabel,
        reason
      };
    })
    .sort(
      (a, b) =>
        RADAR_STATUS_ORDER[a.status] - RADAR_STATUS_ORDER[b.status] ||
        a.donations - b.donations ||
        a.raidAttacks - b.raidAttacks ||
        b.townHallLevel - a.townHallLevel
    );

  return {
    compareDays,
    compareDate,
    hasRaidData,
    suspectCount,
    watchCount,
    rows
  };
}

export function summarizeWarSideStrength(playerDocs = [], totalCount = null, rosterMembers = null) {
  const docs = (Array.isArray(playerDocs) ? playerDocs : []).filter((p) => p && typeof p === 'object');
  const roster = Array.isArray(rosterMembers)
    ? rosterMembers.filter((m) => m && typeof m === 'object')
    : null;
  const hasRoster = Boolean(roster && roster.length > 0);
  const sampleSize = docs.length;
  const count =
    totalCount != null
      ? Math.max(sampleSize, hasRoster ? roster.length : 0, Number(totalCount) || 0)
      : hasRoster
        ? Math.max(sampleSize, roster.length)
        : sampleSize;
  const sampleTarget = Math.min(count || sampleSize, WAR_STRENGTH_MAX_SAMPLE);
  const sampleCoverage = sampleTarget > 0 ? round2(Math.min(1, sampleSize / sampleTarget)) : 0;

  const thSource = hasRoster ? roster : docs;
  let th19Count = 0;
  let th18Count = 0;
  let sumTh = 0;
  for (const m of thSource) {
    const th = Math.max(0, Number(m.townHallLevel ?? m.townhallLevel ?? m.th ?? 0) || 0);
    sumTh += th;
    if (th >= 19) th19Count += 1;
    else if (th === 18) th18Count += 1;
  }

  let sumHeroLevels = 0;
  let sumMaxedEpics = 0;

  for (const p of docs) {
    const heroes = Array.isArray(p.heroes) ? p.heroes : [];
    let heroSum = 0;
    for (const h of heroes) {
      if (!h || typeof h !== 'object') continue;
      const hName = String(h.name || '').trim();
      if (BUILDER_HERO_NAMES.has(hName)) continue;
      if (h.village && h.village !== 'home') continue;
      heroSum += Math.max(0, Number(h.level) || 0);
    }
    sumHeroLevels += heroSum;

    const equipment = Array.isArray(p.heroEquipment)
      ? p.heroEquipment
      : Array.isArray(p.equipment)
        ? p.equipment
        : [];
    let maxedEpics = 0;
    for (const eq of equipment) {
      if (!eq || typeof eq !== 'object') continue;
      if (eq.village && eq.village !== 'home') continue;
      const level = Math.max(0, Number(eq.level) || 0);
      const maxLevel = Math.max(0, Number(eq.maxLevel) || 0);
      const eqNameLower = String(eq.name || '').trim().toLowerCase();
      const isKnownMythic = eqNameLower === 'blizzard axe' || maxLevel >= 33;
      if (!isKnownMythic && ((maxLevel === 27 && level >= 27) || (maxLevel === 0 && level === 27))) {
        maxedEpics += 1;
      }
    }
    sumMaxedEpics += maxedEpics;
  }

  return {
    count,
    sampleSize,
    sampleTarget,
    sampleCoverage,
    th19Count,
    th18Count,
    avgTh: thSource.length > 0 ? round1(sumTh / thSource.length) : 0,
    avgHeroSum: sampleSize > 0 ? round1(sumHeroLevels / sampleSize) : 0,
    avgMaxedEpics: sampleSize > 0 ? round1(sumMaxedEpics / sampleSize) : 0
  };
}

export function buildWarStrengthCompare(ownDocs = [], oppDocs = [], opts = {}) {
  const own = summarizeWarSideStrength(ownDocs, opts?.ownCount, opts?.ownRoster);
  const opponent = summarizeWarSideStrength(oppDocs, opts?.oppCount, opts?.oppRoster);

  const th19Diff = own.th19Count - opponent.th19Count;
  const avgThDiff = round1(own.avgTh - opponent.avgTh);
  const heroSumDiff = Math.round(own.avgHeroSum - opponent.avgHeroSum);
  const epicsDiff = round1(own.avgMaxedEpics - opponent.avgMaxedEpics);

  const ownIncomplete =
    own.sampleSize === 0 || (own.sampleTarget > 0 && own.sampleSize / own.sampleTarget < 0.6);
  const oppIncomplete =
    opponent.sampleSize === 0 ||
    (opponent.sampleTarget > 0 && opponent.sampleSize / opponent.sampleTarget < 0.6);
  const sampleIncomplete = Boolean(ownIncomplete || oppIncomplete);

  let advantage = 'even';
  let verdict = '双方势均力敌 · 拼细节';

  if (sampleIncomplete) {
    advantage = 'even';
    verdict = '双方样本覆盖不足 · 仅供参考';
  } else {
    const score = th19Diff * 3 + avgThDiff * 4 + heroSumDiff / 15 + epicsDiff * 1.5;
    const parts = [];
    if (th19Diff > 0) parts.push(`我方 19 本多 ${th19Diff} 座`);
    else if (th19Diff < 0) parts.push(`对手 19 本多 ${Math.abs(th19Diff)} 座`);
    else if (Math.abs(avgThDiff) >= 0.4) {
      parts.push(avgThDiff > 0 ? `我方均本 +${avgThDiff}` : `对手均本 +${Math.abs(avgThDiff)}`);
    }

    if (Math.abs(heroSumDiff) >= 8) {
      parts.push(`六王总级 ${heroSumDiff > 0 ? `+${heroSumDiff}` : heroSumDiff}`);
    }
    if (Math.abs(epicsDiff) >= 0.8) {
      parts.push(`满级史诗 ${epicsDiff > 0 ? `+${epicsDiff}` : epicsDiff}`);
    }

    if (score >= 3) {
      advantage = 'own';
      verdict = parts.length ? `${parts.join(' · ')} · 优势局` : '我方整体战力占优 · 优势局';
    } else if (score <= -3) {
      advantage = 'opp';
      verdict = parts.length ? `${parts.join(' · ')} · 硬仗` : '对手整体战力占优 · 硬仗';
    } else {
      advantage = 'even';
      verdict = parts.length ? `${parts.join(' · ')} · 拼细节` : '双方势均力敌 · 拼细节';
    }
  }

  return {
    own,
    opponent,
    diff: {
      th19: th19Diff,
      avgTh: avgThDiff,
      avgHeroSum: heroSumDiff,
      avgMaxedEpics: epicsDiff
    },
    sampleIncomplete,
    advantage,
    verdict
  };
}

export function sanitizeFetchError(settled) {
  if (!settled) return 'fetch_error';
  if (settled.status === 'rejected') {
    return settled.reason?.name === 'AbortError' ? 'timeout' : 'fetch_error';
  }
  const res = settled.value;
  if (res && !res.ok && Number(res.status) > 0) {
    return `HTTP ${res.status}`;
  }
  return 'fetch_error';
}

export function mergeClanFetchResults({
  entry,
  prevClan = null,
  profileSettled,
  warSettled,
  raidSettled,
  strengthCompare = null
}) {
  const skel = buildSkeletonClan(entry);
  const hasPrevMembers = Boolean(
    prevClan && Array.isArray(prevClan.members) && prevClan.members.length > 0
  );
  const profileData = profileSettled?.status === 'fulfilled' ? profileSettled.value?.data : null;
  const profileOk = Boolean(
    profileSettled?.status === 'fulfilled' &&
      profileSettled.value?.ok &&
      profileData &&
      typeof profileData === 'object' &&
      normalizeClanTag(profileData.tag) === skel.tag &&
      Array.isArray(profileData.memberList)
  );

  if (!profileOk) {
    const safeError = sanitizeFetchError(profileSettled);
    if (hasPrevMembers) {
      return {
        fresh: false,
        clan: {
          ...prevClan,
          alias: entry?.name || prevClan.alias || prevClan.name || '',
          stale: true,
          error: safeError
        }
      };
    }
    return {
      fresh: false,
      clan: {
        ...skel,
        error: safeError
      }
    };
  }

  const profile = transformClanProfileAndMembers(profileSettled.value.data);

  let currentWar = null;
  if (warSettled?.status === 'fulfilled' && warSettled.value?.ok && warSettled.value?.data) {
    currentWar = transformCurrentWar(warSettled.value.data);
    if (
      (currentWar.state === 'preparation' || currentWar.state === 'inWar') &&
      strengthCompare
    ) {
      currentWar.strengthCompare = strengthCompare;
    }
  } else if (warSettled?.status === 'fulfilled' && warSettled.value?.status === 403) {
    currentWar = transformCurrentWar({ state: 'private' });
  } else if (prevClan?.currentWar) {
    currentWar = prevClan.currentWar;
  }

  let raidWeekend = null;
  if (
    raidSettled?.status === 'fulfilled' &&
    raidSettled.value?.ok &&
    raidSettled.value?.data &&
    Array.isArray(raidSettled.value.data.items)
  ) {
    const parsedRaid = transformRaidSeason(raidSettled.value.data);
    raidWeekend = parsedRaid ? { ...parsedRaid, stale: false } : null;
  } else if (prevClan?.raidWeekend) {
    raidWeekend = { ...prevClan.raidWeekend, stale: true };
  }

  return {
    fresh: true,
    clan: {
      ...profile,
      alias: entry?.name || profile.name,
      currentWar,
      raidWeekend,
      inactiveRadar: emptyInactiveRadar(),
      stale: false,
      error: ''
    }
  };
}

function emptyInactiveRadar() {
  return {
    compareDays: 0,
    compareDate: '',
    hasRaidData: false,
    suspectCount: 0,
    watchCount: 0,
    rows: []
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
    inactiveRadar: emptyInactiveRadar(),
    error: ''
  };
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

async function fetchWarStrengthCompare(warRawData, apiBase, token) {
  const sortTop = (members) =>
    (Array.isArray(members) ? [...members] : [])
      .sort((a, b) => (Number(a?.mapPosition) || 999) - (Number(b?.mapPosition) || 999))
      .slice(0, WAR_STRENGTH_MAX_SAMPLE)
      .map((m) => normalizeClanTag(m?.tag || ''))
      .filter(Boolean);

  const ownAllCount = Array.isArray(warRawData?.clan?.members) ? warRawData.clan.members.length : 0;
  const oppAllCount = Array.isArray(warRawData?.opponent?.members) ? warRawData.opponent.members.length : 0;
  const ownTags = sortTop(warRawData?.clan?.members);
  const oppTags = sortTop(warRawData?.opponent?.members);
  if (ownTags.length === 0 || oppTags.length === 0) return null;

  const jobs = [
    ...ownTags.map((tag) => ({ side: 'own', tag })),
    ...oppTags.map((tag) => ({ side: 'opp', tag }))
  ];

  const ownDocs = [];
  const oppDocs = [];

  await runPool(jobs, WAR_STRENGTH_CONCURRENCY, async (job) => {
    try {
      const res = await fetchCoCApi(
        `${apiBase}/players/${encodeURIComponent(job.tag)}`,
        token,
        PLAYER_FETCH_TIMEOUT_MS
      );
      if (
        res.ok &&
        res.data &&
        typeof res.data === 'object' &&
        normalizeClanTag(res.data.tag) === job.tag &&
        Number(res.data.townHallLevel) > 0 &&
        Array.isArray(res.data.heroes)
      ) {
        if (job.side === 'own') ownDocs.push(res.data);
        else oppDocs.push(res.data);
      }
    } catch {
      // 单名玩家超时或失败不影响整体部落战同步
    }
  });

  return buildWarStrengthCompare(ownDocs, oppDocs, {
    ownCount: ownAllCount,
    oppCount: oppAllCount,
    ownRoster: warRawData?.clan?.members,
    oppRoster: warRawData?.opponent?.members
  });
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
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
  const todayDate = updatedAt.slice(0, 10);
  const prevLive = readJsonSafe(OUT_FILE);
  const prevHistory = readJsonSafe(HISTORY_FILE);

  if (!token) {
    // 若本地已存在同步成功的 13 盟真实数据，严禁抹成空；直接补齐 memberDirectory、inactiveRadar 与历史快照
    if (prevLive?.configured === true && Number(prevLive?.syncedCount) > 0 && prevLive?.clans) {
      const snapshotDate = isIsoDateString(String(prevLive.updatedAt || '').slice(0, 10))
        ? String(prevLive.updatedAt).slice(0, 10)
        : todayDate;
      const nextHistory = updateHistorySnapshots(prevHistory, prevLive.clans, snapshotDate);
      if (prevLive.updatedAt) {
        nextHistory.updatedAt = prevLive.updatedAt;
      }

      const memberDirectory = buildMemberDirectory(prevLive.clans);
      const enrichedClans = {};
      for (const [clanTag, clan] of Object.entries(prevLive.clans)) {
        enrichedClans[clanTag] = {
          ...clan,
          inactiveRadar: computeInactiveRadar(
            clan.members,
            clan.raidWeekend,
            nextHistory.days,
            clanTag,
            snapshotDate
          )
        };
      }

      const { apiBase: _omitApiBase, ...restPrevLive } = prevLive;
      const enrichedLive = {
        ...restPrevLive,
        memberDirectory,
        clans: enrichedClans
      };

      fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
      fs.writeFileSync(OUT_FILE, `${JSON.stringify(enrichedLive, null, 2)}\n`, 'utf8');
      fs.writeFileSync(HISTORY_FILE, `${JSON.stringify(nextHistory)}\n`, 'utf8');
      console.log(
        `[sync-alliance-live] COC_API_TOKEN not set; preserved synced data (${prevLive.syncedCount}/${prevLive.clanCount} clans, ${Object.keys(memberDirectory).length} members) & refreshed history (${nextHistory.days.length}d) -> ${OUT_FILE}`
      );
      return;
    }

    const clans = {};
    for (const entry of allianceClans) {
      const skel = buildSkeletonClan(entry);
      if (skel.tag) clans[skel.tag] = skel;
    }
    let effectiveUpdatedAt = updatedAt;
    if (prevLive) {
      const prevKeys = Object.keys(prevLive?.clans || {}).sort().join(',');
      const nextKeys = Object.keys(clans).sort().join(',');
      const sameNames = Object.keys(clans).every((k) => prevLive?.clans?.[k]?.name === clans[k].name);
      if (prevLive?.configured === false && prevKeys === nextKeys && sameNames && prevLive.updatedAt) {
        effectiveUpdatedAt = prevLive.updatedAt;
      }
    }
    const output = {
      configured: false,
      updatedAt: effectiveUpdatedAt,
      clanCount: Object.keys(clans).length,
      syncedCount: 0,
      note: '尚未配置 COC_API_TOKEN（GitHub Secrets），已生成 13 个兄弟部落基础骨架；配置后将每 2 小时自动同步实时捐兵、部落战直播与周末都城 6 刀。',
      memberDirectory: {},
      clans
    };
    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
    if (!fs.existsSync(HISTORY_FILE)) {
      fs.writeFileSync(HISTORY_FILE, `${JSON.stringify({ updatedAt: effectiveUpdatedAt, days: [] })}\n`, 'utf8');
    }
    console.log(`[sync-alliance-live] COC_API_TOKEN not set; wrote unconfigured skeleton (${output.clanCount} clans) -> ${OUT_FILE}`);
    return;
  }

  const clans = {};
  let freshSyncedCount = 0;

  for (const entry of allianceClans) {
    const skel = buildSkeletonClan(entry);
    const tag = skel.tag;
    if (!tag) continue;
    const enc = encodeURIComponent(tag);
    const prevClan = prevLive?.clans?.[tag] || null;

    const [profileSettled, warSettled, raidSettled] = await Promise.allSettled([
      fetchCoCApi(`${apiBase}/clans/${enc}`, token),
      fetchCoCApi(`${apiBase}/clans/${enc}/currentwar`, token),
      fetchCoCApi(`${apiBase}/clans/${enc}/capitalraidseasons?limit=1`, token)
    ]);

    let strengthCompare = null;
    if (
      profileSettled.status === 'fulfilled' &&
      profileSettled.value?.ok &&
      profileSettled.value?.data &&
      warSettled.status === 'fulfilled' &&
      warSettled.value?.ok &&
      warSettled.value?.data
    ) {
      const warState = String(warSettled.value.data.state || '');
      if (warState === 'preparation' || warState === 'inWar') {
        strengthCompare = await fetchWarStrengthCompare(warSettled.value.data, apiBase, token);
      }
    }

    const merged = mergeClanFetchResults({
      entry,
      prevClan,
      profileSettled,
      warSettled,
      raidSettled,
      strengthCompare
    });

    clans[tag] = merged.clan;
    if (merged.fresh) {
      freshSyncedCount += 1;
    } else {
      console.warn(
        `[sync-alliance-live] ${entry.name} (${tag}) profile failed: ${merged.clan.error}${merged.clan.stale ? ' (preserved previous snapshot)' : ''}`
      );
    }
  }

  if (freshSyncedCount === 0 && Number(prevLive?.syncedCount) > 0) {
    console.error(
      `[sync-alliance-live] 0/${Object.keys(clans).length} clans synced freshly; refusing to overwrite existing alliance-live.json (${prevLive.syncedCount} synced) and alliance-history.json.`
    );
    process.exitCode = 1;
    return;
  }

  const nextHistory = updateHistorySnapshots(prevHistory, clans, todayDate);
  nextHistory.updatedAt = updatedAt;

  for (const [clanTag, clan] of Object.entries(clans)) {
    if (clan.stale && clan.inactiveRadar && Array.isArray(clan.inactiveRadar.rows)) {
      continue;
    }
    if (Array.isArray(clan.members) && clan.members.length > 0) {
      clan.inactiveRadar = computeInactiveRadar(
        clan.members,
        clan.raidWeekend,
        nextHistory.days,
        clanTag,
        todayDate
      );
    }
  }

  const memberDirectory = buildMemberDirectory(clans);
  const syncedCount = freshSyncedCount;

  const output = {
    configured: true,
    updatedAt,
    clanCount: Object.keys(clans).length,
    syncedCount,
    note: `已从官方 API 自动同步 ${syncedCount}/${Object.keys(clans).length} 个兄弟部落的实时捐兵、部落战与周末都城突袭数据。`,
    memberDirectory,
    clans
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  fs.writeFileSync(HISTORY_FILE, `${JSON.stringify(nextHistory)}\n`, 'utf8');
  console.log(
    `[sync-alliance-live] Synced ${syncedCount}/${output.clanCount} alliance clans (${Object.keys(memberDirectory).length} members, history ${nextHistory.days.length}d) -> ${OUT_FILE}`
  );
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[sync-alliance-live] failed:', err.message);
    process.exitCode = 1;
  });
}
