/**
 * 个人成长与荣誉殿堂核心计算引擎
 * - 8 维满本进度仪表盘（英雄 / 史诗装备 / 核心防御 / 城墙 / 战宠 / 兵种 / 法术 / 夜世界）
 * - 轻量成长快照生成与同账号跨期对比（严格按玩家标签隔离）
 * - ClashKing 生涯高光提取（最长连三 / 最快三星秒数 / 部落坚守天数 / 传奇最高杯与排名 / 自动里程碑）
 * - 12 枚真实数据驱动荣誉勋章评定与首领专属称号生成
 */

import { HERO_EQUIPMENTS } from '../data/game-data.js?v=20261224-20';
import { normalizeTag, parseCoCTime } from './clan-intel.js?v=20261224-20';

const EPIC_TOTAL_DEFAULT = HERO_EQUIPMENTS.filter((e) => e.rarity === 'epic' && e.gameId).length || 16;

const TH_HERO_MAX_SUM = {
  7: 10,
  8: 20,
  9: 70,
  10: 100,
  11: 150,
  12: 210,
  13: 275,
  14: 305,
  15: 355,
  16: 385,
  17: 435,
  18: 465,
  19: 510
};

const TH_SPELL_MAX_LIGHTNING = {
  7: 4,
  8: 5,
  9: 6,
  10: 7,
  11: 8,
  12: 9,
  13: 10,
  14: 11,
  15: 12,
  16: 12,
  17: 13,
  18: 14,
  19: 14
};

const TH_SPELL_MAX_EARTHQUAKE = {
  8: 2,
  9: 3,
  10: 4,
  11: 5,
  12: 5,
  13: 5,
  14: 6,
  15: 6,
  16: 7,
  17: 8,
  18: 8,
  19: 8
};

const HOME_HERO_NAMES = new Set([
  'barbarian king',
  'archer queen',
  'grand warden',
  'royal champion',
  'minion prince',
  'dragon duke'
]);

const EPIC_NAME_SET = new Set([
  'electro boots',
  'rocket spear',
  'frost flake',
  'fireball',
  'heroic torch',
  'spiky ball',
  'giant gauntlet',
  'snake bracelet',
  'stick horse',
  'magic mirror',
  'action figure',
  'frozen arrow',
  'dark crown',
  'meteor staff',
  'rocket backpack',
  'revenge deck'
]);

function clampPct(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function round1(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

function lookupThCap(table, th, fallbackLow = 1, fallbackHigh = 1) {
  const n = Math.floor(Number(th) || 0);
  if (table[n] !== undefined) return table[n];
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  if (!keys.length) return fallbackLow;
  if (n < keys[0]) return fallbackLow;
  return table[keys[keys.length - 1]] ?? fallbackHigh;
}

function extractItems(input) {
  if (Array.isArray(input)) return input;
  if (input && Array.isArray(input.items)) return input.items;
  return [];
}

function formatUtcDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTownHall(profile, officialPlayer = null) {
  const pTh = Number(profile?.townHall ?? profile?.th ?? 0) || 0;
  const oTh = Number(officialPlayer?.th ?? officialPlayer?.townHallLevel ?? 0) || 0;
  return Math.max(0, pTh || oTh);
}

function extractHeroStats(profile, officialPlayer = null) {
  const pHeroes = Array.isArray(profile?.heroes) ? profile.heroes : [];
  if (pHeroes.length > 0) {
    let sum = 0;
    let aqLevel = 0;
    for (const h of pHeroes) {
      const lv = Math.max(0, Number(h?.level ?? h?.lvl ?? 0) || 0);
      sum += lv;
      const key = String(h?.key || '').toLowerCase();
      const name = String(h?.name || '').toLowerCase();
      if (key === 'aq' || Number(h?.id) === 28000001 || name === 'archer queen' || name === '弓箭女皇') {
        aqLevel = Math.max(aqLevel, lv);
      }
    }
    return { levelSum: sum, count: pHeroes.length, aqLevel };
  }

  const oHeroes = Array.isArray(officialPlayer?.heroes) ? officialPlayer.heroes : [];
  if (oHeroes.length > 0) {
    let sum = 0;
    let count = 0;
    let aqLevel = 0;
    for (const h of oHeroes) {
      if (!h || typeof h !== 'object') continue;
      if (h.village && String(h.village).toLowerCase() !== 'home') continue;
      const name = String(h.name || '').trim().toLowerCase();
      if (name && !HOME_HERO_NAMES.has(name)) continue;
      const lv = Math.max(0, Number(h.level ?? h.lvl ?? 0) || 0);
      sum += lv;
      count += 1;
      if (name === 'archer queen') aqLevel = Math.max(aqLevel, lv);
    }
    if (count > 0) return { levelSum: sum, count, aqLevel };
  }

  const psHeroes = profile?.progressStats?.heroes;
  if (psHeroes && Number(psHeroes.count || psHeroes.levelSum) > 0) {
    return {
      levelSum: Math.max(0, Number(psHeroes.levelSum || 0)),
      count: Math.max(0, Number(psHeroes.count || 0)),
      aqLevel: 0
    };
  }

  return { levelSum: 0, count: 0, aqLevel: 0 };
}

function extractEquipmentStats(profile, officialPlayer = null) {
  const psEq = profile?.progressStats?.equipment;
  let readyEpics = 0;
  let totalEpics = EPIC_TOTAL_DEFAULT;
  let mythicCount = 0;
  let axeLevel = 0;
  let avgEpicLevel = 0;
  let hasData = false;

  const pReady = Array.isArray(profile?.readyEpics) ? profile.readyEpics : [];
  const pLow = Array.isArray(profile?.lowLevelEpics) ? profile.lowLevelEpics : [];
  const pUnknown = Array.isArray(profile?.unknownNewEquipments) ? profile.unknownNewEquipments : [];

  if (pReady.length > 0 || pLow.length > 0) {
    hasData = true;
    readyEpics = pReady.length;
    totalEpics = Math.max(EPIC_TOTAL_DEFAULT, pReady.length + pLow.length);
    const ownedLevels = [...pReady, ...pLow]
      .map((e) => Math.max(0, Number(e?.level ?? e?.lvl ?? 0) || 0))
      .filter((lv) => lv > 0);
    avgEpicLevel = ownedLevels.length > 0
      ? round1(ownedLevels.reduce((s, lv) => s + lv, 0) / ownedLevels.length)
      : 0;
  }

  for (const item of pUnknown) {
    const label = String(item?.label || item?.name || '').toLowerCase();
    const lv = Math.max(0, Number(item?.level ?? item?.lvl ?? 0) || 0);
    const id = Number(item?.id || 0);
    if (lv > 0 && (id === 90000063 || label.includes('神话') || label.includes('战斧') || label.includes('blizzard axe'))) {
      mythicCount = Math.max(mythicCount, 1);
      axeLevel = Math.max(axeLevel, lv);
    }
  }

  const oEquip = Array.isArray(officialPlayer?.equipment)
    ? officialPlayer.equipment
    : Array.isArray(officialPlayer?.heroEquipment)
      ? officialPlayer.heroEquipment
      : [];

  if (oEquip.length > 0) {
    hasData = true;
    let oReady = 0;
    const oEpicLevels = [];
    let oMythic = 0;
    for (const item of oEquip) {
      if (!item || typeof item !== 'object') continue;
      const name = String(item.name || '').trim().toLowerCase();
      const lv = Math.max(0, Number(item.level ?? item.lvl ?? 0) || 0);
      const maxLv = Math.max(0, Number(item.maxLevel ?? 0) || 0);
      if (lv > 0 && (maxLv >= 33 || name === 'blizzard axe' || name.includes('blizzard axe'))) {
        oMythic += 1;
        axeLevel = Math.max(axeLevel, lv);
        continue;
      }
      if (EPIC_NAME_SET.has(name)) {
        if (lv >= 18) oReady += 1;
        if (lv > 0) oEpicLevels.push(lv);
      }
    }
    if (pReady.length === 0 && pLow.length === 0) {
      readyEpics = oReady;
      avgEpicLevel = oEpicLevels.length > 0
        ? round1(oEpicLevels.reduce((s, lv) => s + lv, 0) / oEpicLevels.length)
        : 0;
    }
    mythicCount = Math.max(mythicCount, oMythic);
  }

  if (psEq && typeof psEq === 'object') {
    if (Number(psEq.totalEpics) > 0) totalEpics = Math.max(totalEpics, Number(psEq.totalEpics));
    if (!hasData && (Number(psEq.readyEpics) > 0 || Number(psEq.avgEpicLevel) > 0 || Number(psEq.mythicCount) > 0)) {
      hasData = true;
      readyEpics = Math.max(0, Number(psEq.readyEpics) || 0);
      avgEpicLevel = Math.max(0, Number(psEq.avgEpicLevel) || 0);
    }
    mythicCount = Math.max(mythicCount, Math.max(0, Number(psEq.mythicCount) || 0));
  }

  return { hasData, readyEpics, totalEpics, mythicCount, axeLevel, avgEpicLevel };
}

function extractSimpleSpellLevels(profile, officialPlayer = null) {
  const fromProfile = profile?.spellLevels && typeof profile.spellLevels === 'object' ? profile.spellLevels : null;
  let lightning = Number(fromProfile?.lightning || 0) || 0;
  let earthquake = Number(fromProfile?.earthquake || 0) || 0;

  const oSpells = officialPlayer?.spells;
  if (Array.isArray(oSpells)) {
    for (const s of oSpells) {
      const name = String(s?.name || '').trim().toLowerCase();
      const lv = Math.max(0, Number(s?.level ?? s?.lvl ?? 0) || 0);
      if (lv <= 0) continue;
      if (!lightning && (name === 'lightning spell' || name === 'lightning')) lightning = lv;
      if (!earthquake && (name === 'earthquake spell' || name === 'earthquake')) earthquake = lv;
    }
  } else if (oSpells && typeof oSpells === 'object') {
    if (!lightning && Number(oSpells.lightning) > 0) lightning = Number(oSpells.lightning);
    if (!earthquake && Number(oSpells.earthquake) > 0) earthquake = Number(oSpells.earthquake);
  }

  return { lightning, earthquake };
}

/**
 * 计算村庄 8 维满本进度仪表盘。
 * - 含 `profile.progressStats` 时进入 `'full_json'` 模式；
 * - 仅有官方同步或英雄/装备数据时进入 `'official_api'` 模式（未导出维度标 `available: false`）；
 * - 无有效数据时进入 `'manual'` 模式。
 */
export function computeVillageProgress8D(profile, officialPlayer = null) {
  const th = getTownHall(profile, officialPlayer);
  const ps = profile?.progressStats && typeof profile.progressStats === 'object' ? profile.progressStats : null;
  const heroInfo = extractHeroStats(profile, officialPlayer);
  const equipInfo = extractEquipmentStats(profile, officialPlayer);
  const simpleSpells = extractSimpleSpellLevels(profile, officialPlayer);

  const hasJsonStats = Boolean(
    ps && (
      Number(ps.defenses?.buildingCount) > 0 ||
      Number(ps.walls?.totalCount) > 0 ||
      Number(ps.pets?.unlockedCount) > 0 ||
      Number(ps.units?.unlockedCount) > 0 ||
      Number(ps.spells?.unlockedCount) > 0 ||
      Number(ps.builderBase?.bhLevel) > 0 ||
      Number(ps.heroes?.count) > 0
    )
  );

  const hasOfficialData = Boolean(
    officialPlayer ||
    profile?.source === 'official_api' ||
    heroInfo.count > 0 ||
    equipInfo.hasData ||
    simpleSpells.lightning > 0 ||
    simpleSpells.earthquake > 0
  );

  const mode = hasJsonStats ? 'full_json' : (hasOfficialData ? 'official_api' : 'manual');

  // 1. 六王
  const heroMaxSum = Number(ps?.heroes?.maxSum) > 0
    ? Number(ps.heroes.maxSum)
    : lookupThCap(TH_HERO_MAX_SUM, th || 19, 10, 510);
  const heroesAvailable = heroInfo.count > 0 && heroInfo.levelSum > 0;
  const heroesPct = heroesAvailable ? clampPct((heroInfo.levelSum / Math.max(1, heroMaxSum)) * 100) : 0;
  const heroesDim = {
    key: 'heroes',
    label: '六王',
    pct: heroesPct,
    detail: heroesAvailable ? `总级 ${heroInfo.levelSum}/${heroMaxSum}` : '导入 JSON 解锁',
    available: heroesAvailable
  };

  // 2. 史诗装备
  const equipAvailable = equipInfo.hasData;
  let equipPct = 0;
  if (equipAvailable) {
    const readyRatio = equipInfo.readyEpics / Math.max(1, equipInfo.totalEpics);
    const avgRatio = equipInfo.avgEpicLevel > 0 ? Math.min(1, equipInfo.avgEpicLevel / 27) : readyRatio;
    const mythicBonus = equipInfo.mythicCount > 0 ? 5 : 0;
    equipPct = clampPct(readyRatio * 60 + avgRatio * 40 + mythicBonus);
  }
  const equipmentDim = {
    key: 'equipment',
    label: '史诗装备',
    pct: equipPct,
    detail: equipAvailable
      ? `${equipInfo.readyEpics}/${equipInfo.totalEpics} 成型${equipInfo.mythicCount > 0 ? ` · 神话×${equipInfo.mythicCount}` : ''}`
      : '导入 JSON 解锁',
    available: equipAvailable
  };

  // 3. 核心防御
  const psDef = ps?.defenses;
  const defensesAvailable = Boolean(psDef && Number(psDef.maxEstimate) > 0 && Number(psDef.buildingCount) > 0);
  const defensesPct = defensesAvailable
    ? clampPct((Number(psDef.totalLevel || 0) / Math.max(1, Number(psDef.maxEstimate))) * 100)
    : 0;
  const missingDefCount = Array.isArray(profile?.missingDefenses) ? profile.missingDefenses.length : 0;
  const defensesDim = {
    key: 'defenses',
    label: '核心防御',
    pct: defensesPct,
    detail: defensesAvailable
      ? `${psDef.buildingCount} 座防御${missingDefCount > 0 ? ` · 缺${missingDefCount}座新防` : ' · 已建齐'}`
      : '导入 JSON 解锁',
    available: defensesAvailable
  };

  // 4. 城墙
  const psWalls = ps?.walls;
  const wallsAvailable = Boolean(psWalls && Number(psWalls.totalCount) > 0);
  let wallsPct = 0;
  if (wallsAvailable) {
    const total = Math.max(1, Number(psWalls.totalCount));
    const maxWallLv = Math.max(1, Number(psWalls.maxWallLevel || 19));
    const levelSum = Number(psWalls.levelSum || 0);
    if (levelSum > 0) {
      wallsPct = clampPct((levelSum / (total * maxWallLv)) * 100);
    } else {
      const maxCnt = Math.max(0, Number(psWalls.maxCount || 0));
      const highCnt = Math.max(maxCnt, Number(psWalls.highLevelCount || 0));
      wallsPct = clampPct(((maxCnt + (highCnt - maxCnt) * 0.85) / total) * 100);
    }
  }
  const wallsDim = {
    key: 'walls',
    label: '城墙',
    pct: wallsPct,
    detail: wallsAvailable
      ? `满墙 ${Number(psWalls.maxCount || 0)}/${psWalls.totalCount} · 高阶 ${Number(psWalls.highLevelCount || 0)} 块`
      : '导入 JSON 解锁',
    available: wallsAvailable
  };

  // 5. 战宠
  const psPets = ps?.pets;
  const petsAvailable = Boolean(psPets && Number(psPets.unlockedCount) > 0 && Number(psPets.maxSum) > 0);
  const petsPct = petsAvailable
    ? clampPct((Number(psPets.levelSum || 0) / Math.max(1, Number(psPets.maxSum))) * 100)
    : 0;
  const petsDim = {
    key: 'pets',
    label: '战宠',
    pct: petsPct,
    detail: petsAvailable
      ? `${psPets.unlockedCount} 只战宠 · 总级 ${psPets.levelSum}/${psPets.maxSum}`
      : (th > 0 && th < 14 ? 'TH14 解锁战宠' : '导入 JSON 解锁'),
    available: petsAvailable
  };

  // 6. 兵种
  const psUnits = ps?.units;
  const unitsAvailable = Boolean(psUnits && Number(psUnits.unlockedCount) > 0 && Number(psUnits.maxSum) > 0);
  const unitsPct = unitsAvailable
    ? clampPct((Number(psUnits.levelSum || 0) / Math.max(1, Number(psUnits.maxSum))) * 100)
    : 0;
  const unitsDim = {
    key: 'units',
    label: '兵种',
    pct: unitsPct,
    detail: unitsAvailable
      ? `${psUnits.unlockedCount} 种兵力 · 总级 ${psUnits.levelSum}/${psUnits.maxSum}`
      : '导入 JSON 解锁',
    available: unitsAvailable
  };

  // 7. 法术（优先用完整 JSON 法术总级；仅有官方同步时用闪电+地震真实估算）
  const psSpells = ps?.spells;
  let spellsAvailable = false;
  let spellsPct = 0;
  let spellsDetail = '导入 JSON 解锁';
  if (psSpells && Number(psSpells.unlockedCount) > 0 && Number(psSpells.maxSum) > 0) {
    spellsAvailable = true;
    spellsPct = clampPct((Number(psSpells.levelSum || 0) / Math.max(1, Number(psSpells.maxSum))) * 100);
    spellsDetail = `${psSpells.unlockedCount} 种法术 · 总级 ${psSpells.levelSum}/${psSpells.maxSum}`;
  } else if (simpleSpells.lightning > 0 || simpleSpells.earthquake > 0) {
    spellsAvailable = true;
    const ratios = [];
    if (simpleSpells.lightning > 0) {
      const capL = lookupThCap(TH_SPELL_MAX_LIGHTNING, th || 19, 4, 14);
      ratios.push(Math.min(1, simpleSpells.lightning / Math.max(1, capL)));
    }
    if (simpleSpells.earthquake > 0) {
      const capE = lookupThCap(TH_SPELL_MAX_EARTHQUAKE, th || 19, 2, 8);
      ratios.push(Math.min(1, simpleSpells.earthquake / Math.max(1, capE)));
    }
    spellsPct = clampPct((ratios.reduce((s, r) => s + r, 0) / Math.max(1, ratios.length)) * 100);
    spellsDetail = `闪电 Lv.${simpleSpells.lightning || '-'} / 地震 Lv.${simpleSpells.earthquake || '-'}`;
  }
  const spellsDim = {
    key: 'spells',
    label: '法术',
    pct: spellsPct,
    detail: spellsDetail,
    available: spellsAvailable
  };

  // 8. 夜世界
  const psBb = ps?.builderBase;
  const bbAvailable = Boolean(psBb && Number(psBb.bhLevel) > 0);
  let bbPct = 0;
  if (bbAvailable) {
    const bhLevel = Math.max(1, Number(psBb.bhLevel));
    const heroSum = Math.max(0, Number(psBb.heroSum || 0));
    const bldgPct = clampPct(psBb.buildingAvgPct);
    const bhPct = clampPct((bhLevel / 10) * 100);
    const heroCap = bhLevel >= 8 ? 70 : (bhLevel >= 5 ? 35 : 0);
    const heroPct = heroCap > 0 ? clampPct((heroSum / heroCap) * 100) : 100;
    bbPct = clampPct(bhPct * 0.3 + bldgPct * 0.45 + heroPct * 0.25);
  }
  const builderBaseDim = {
    key: 'builderBase',
    label: '夜世界',
    pct: bbPct,
    detail: bbAvailable
      ? `BH${psBb.bhLevel} · 双王 ${Number(psBb.heroSum || 0)} 级 · 建筑 ${clampPct(psBb.buildingAvgPct)}%`
      : '导入 JSON 解锁',
    available: bbAvailable
  };

  const dimensions = [
    heroesDim,
    equipmentDim,
    defensesDim,
    wallsDim,
    petsDim,
    unitsDim,
    spellsDim,
    builderBaseDim
  ];

  const availableDims = dimensions.filter((d) => d.available);
  const availableCount = availableDims.length;
  const overallPct = availableCount > 0
    ? clampPct(availableDims.reduce((sum, d) => sum + d.pct, 0) / availableCount)
    : 0;

  return {
    overallPct,
    mode,
    availableCount,
    dimensions
  };
}

/**
 * 生成轻量成长快照（用于跨日进度对比与云同步归档）。
 */
export function createGrowthSnapshot(profile, progress8D, nowIso = new Date().toISOString()) {
  const safeIso = typeof nowIso === 'string' && nowIso.trim()
    ? nowIso.trim()
    : new Date().toISOString();
  const tag = normalizeTag(profile?.tag || '');
  const dayKey = safeIso.slice(0, 10);
  const heroInfo = extractHeroStats(profile, null);
  const equipInfo = extractEquipmentStats(profile, null);
  const maxWalls = Math.max(0, Number(profile?.progressStats?.walls?.maxCount || 0) || 0);
  const overallPct = clampPct(progress8D?.overallPct ?? 0);

  return {
    id: `snap_${(tag ? tag.slice(1) : 'MANUAL')}_${dayKey}`,
    at: safeIso,
    tag,
    th: getTownHall(profile, null),
    heroSum: heroInfo.levelSum,
    readyEpics: equipInfo.readyEpics,
    mythicCount: equipInfo.mythicCount,
    maxWalls,
    overallPct,
    warStars: Math.max(0, Number(profile?.warStars || 0) || 0),
    bestTrophies: Math.max(0, Number(profile?.bestTrophies || 0) || 0)
  };
}

/**
 * 对比同一账号前后两次成长快照；不同账号或缺少标签时绝不乱对比。
 */
export function diffGrowthSnapshots(prevSnap, nextSnap) {
  const empty = { hasDiff: false, daysApart: 0, summaryText: '', deltas: [] };
  if (!prevSnap || !nextSnap || typeof prevSnap !== 'object' || typeof nextSnap !== 'object') {
    return empty;
  }

  const prevTag = normalizeTag(prevSnap.tag || '');
  const nextTag = normalizeTag(nextSnap.tag || '');
  if (!prevTag || !nextTag || prevTag !== nextTag) {
    return empty;
  }

  const prevDate = parseCoCTime(prevSnap.at) || new Date(prevSnap.at);
  const nextDate = parseCoCTime(nextSnap.at) || new Date(nextSnap.at);
  const daysApart = prevDate && nextDate && !Number.isNaN(prevDate.getTime()) && !Number.isNaN(nextDate.getTime())
    ? Math.max(0, Math.round((nextDate.getTime() - prevDate.getTime()) / 86400000))
    : 0;

  const deltas = [];
  const pushPositive = (key, label, diff, formatter) => {
    if (Number.isFinite(diff) && diff > 0) {
      deltas.push({ key, label, delta: diff, text: formatter(diff) });
    }
  };

  const thDiff = (Number(nextSnap.th) || 0) - (Number(prevSnap.th) || 0);
  pushPositive('th', '大本营', thDiff, () => `升至 ${Number(nextSnap.th)} 本`);

  const heroDiff = (Number(nextSnap.heroSum) || 0) - (Number(prevSnap.heroSum) || 0);
  pushPositive('heroSum', '六王', heroDiff, (d) => `六王 +${d} 级`);

  const epicDiff = (Number(nextSnap.readyEpics) || 0) - (Number(prevSnap.readyEpics) || 0);
  pushPositive('readyEpics', '成型史诗', epicDiff, (d) => `成型史诗 +${d} 件`);

  const mythicDiff = (Number(nextSnap.mythicCount) || 0) - (Number(prevSnap.mythicCount) || 0);
  pushPositive('mythicCount', '神话装备', mythicDiff, (d) => `神话装备 +${d} 件`);

  const wallDiff = (Number(nextSnap.maxWalls) || 0) - (Number(prevSnap.maxWalls) || 0);
  pushPositive('maxWalls', '满墙', wallDiff, (d) => `满墙 +${d} 块`);

  const warStarDiff = (Number(nextSnap.warStars) || 0) - (Number(prevSnap.warStars) || 0);
  pushPositive('warStars', '战星', warStarDiff, (d) => `战星 +${d} ★`);

  const trophyDiff = (Number(nextSnap.bestTrophies) || 0) - (Number(prevSnap.bestTrophies) || 0);
  pushPositive('bestTrophies', '最高杯', trophyDiff, (d) => `最高杯 +${d}`);

  const pctDiff = (Number(nextSnap.overallPct) || 0) - (Number(prevSnap.overallPct) || 0);
  if (Number.isFinite(pctDiff) && (pctDiff >= 2 || (deltas.length === 0 && pctDiff >= 1))) {
    deltas.push({ key: 'overallPct', label: '满本率', delta: pctDiff, text: `满本率 +${pctDiff}%` });
  }

  if (deltas.length === 0) {
    return { hasDiff: false, daysApart, summaryText: '', deltas: [] };
  }

  return {
    hasDiff: true,
    daysApart,
    summaryText: `距上次更新：${deltas.map((d) => d.text).join(' · ')}`,
    deltas
  };
}

/**
 * 从 ClashKing `/warhits`、`/join-leave`、`/legend-history` 与官方档案提取生涯高光与自动里程碑。
 */
export function extractCareerHighlights({
  playerTag = '',
  warHits = [],
  joinLeave = [],
  legendHistory = [],
  officialPlayer = null,
  ownClanTag = '',
  now = new Date()
} = {}) {
  const normPlayerTag = normalizeTag(playerTag || officialPlayer?.tag || '');
  const nowDate = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();

  // 1. 解析部落战历史出刀（兼容 ClashKing warHits 数组/items 包裹及扁平攻击数组）
  const rawWarItems = extractItems(warHits);
  const chronologicalAttacks = [];
  let seq = 0;

  for (const item of rawWarItems) {
    if (!item || typeof item !== 'object') continue;
    if (Array.isArray(item.attacks)) {
      const warData = item.war_data || {};
      const endDate = parseCoCTime(warData.endTime) || parseCoCTime(warData.startTime);
      const baseTs = endDate ? endDate.getTime() : 0;
      const dateStr = endDate ? formatUtcDate(endDate) : '';
      const opponentName = String(warData.opponent?.name || '').trim();
      for (const atk of item.attacks) {
        if (!atk || typeof atk !== 'object') continue;
        const defender = atk.defender || {};
        chronologicalAttacks.push({
          ts: baseTs,
          order: Number.isFinite(Number(atk.order)) ? Number(atk.order) : seq,
          seq,
          dateStr,
          stars: Math.max(0, Number(atk.stars) || 0),
          duration: Math.max(0, Number(atk.duration) || 0),
          defenderTh: Math.max(0, Number(defender.townhallLevel ?? atk.defenderTh ?? 0) || 0),
          opponentName
        });
        seq += 1;
      }
    } else if ('stars' in item) {
      const d = parseCoCTime(item.endTime || item.time || item.date);
      chronologicalAttacks.push({
        ts: d ? d.getTime() : 0,
        order: Number.isFinite(Number(item.order)) ? Number(item.order) : seq,
        seq,
        dateStr: d ? formatUtcDate(d) : '',
        stars: Math.max(0, Number(item.stars) || 0),
        duration: Math.max(0, Number(item.duration) || 0),
        defenderTh: Math.max(0, Number(item.defender?.townhallLevel ?? item.defenderTh ?? 0) || 0),
        opponentName: String(item.opponentName || '').trim()
      });
      seq += 1;
    }
  }

  // 按时间正序排（最旧 -> 最新）以精确计算历史最长连三
  chronologicalAttacks.sort((a, b) => {
    if (a.ts !== b.ts) return a.ts - b.ts;
    if (a.order !== b.order) return a.order - b.order;
    return a.seq - b.seq;
  });

  const totalAttacks = chronologicalAttacks.length;
  let totalTriples = 0;
  let maxTripleStreak = 0;
  let curStreak = 0;
  let streakEndDate = '';
  let fastestTripleSec = null;
  let fastestTripleTarget = '';
  let fastestTripleDate = '';
  let fastestTripleOpp = '';

  for (const atk of chronologicalAttacks) {
    if (atk.stars === 3) {
      totalTriples += 1;
      curStreak += 1;
      if (curStreak >= maxTripleStreak) {
        maxTripleStreak = curStreak;
        streakEndDate = atk.dateStr || streakEndDate;
      }
      if (atk.duration > 0 && (fastestTripleSec === null || atk.duration < fastestTripleSec)) {
        fastestTripleSec = atk.duration;
        fastestTripleTarget = atk.defenderTh > 0 ? `TH${atk.defenderTh}` : '';
        fastestTripleDate = atk.dateStr;
        fastestTripleOpp = atk.opponentName;
      }
    } else {
      curStreak = 0;
    }
  }

  const tripleRate = totalAttacks > 0 ? round1((totalTriples / totalAttacks) * 100) : 0;
  const latestAttackDate = chronologicalAttacks.length > 0
    ? chronologicalAttacks[chronologicalAttacks.length - 1].dateStr
    : '';

  // 2. 解析进退记录：计算当前部落坚守天数
  const rawJl = extractItems(joinLeave);
  const parsedJl = rawJl
    .filter((e) => e && typeof e === 'object')
    .map((e) => {
      const dt = parseCoCTime(e.time || e.timestamp || e.joinedAt || e.date);
      return {
        type: String(e.type || '').trim().toLowerCase(),
        clanTag: normalizeTag(e.clan || e.clanTag || e.clan_tag || ''),
        clanName: String(e.clan_name || e.clanName || '').trim(),
        date: dt,
        ts: dt ? dt.getTime() : 0
      };
    })
    .filter((e) => e.clanTag && e.date)
    .sort((a, b) => b.ts - a.ts);

  let currentClanTag = normalizeTag(ownClanTag || officialPlayer?.clanTag || officialPlayer?.clan?.tag || '');
  let currentClanName = String(officialPlayer?.clanName || officialPlayer?.clan?.name || '').trim();

  if (!currentClanTag && parsedJl.length > 0) {
    const latestJoin = parsedJl.find((e) => e.type === 'join');
    if (latestJoin) {
      const newerLeaveSameClan = parsedJl.some(
        (e) => e.type === 'leave' && e.clanTag === latestJoin.clanTag && e.ts > latestJoin.ts
      );
      if (!newerLeaveSameClan) {
        currentClanTag = latestJoin.clanTag;
        if (!currentClanName) currentClanName = latestJoin.clanName;
      }
    }
  }

  let currentClanJoinDate = '';
  let currentClanDays = 0;
  if (currentClanTag) {
    const matchingJoin = parsedJl.find((e) => e.type === 'join' && e.clanTag === currentClanTag);
    if (matchingJoin) {
      if (!currentClanName && matchingJoin.clanName) currentClanName = matchingJoin.clanName;
      currentClanJoinDate = formatUtcDate(matchingJoin.date);
      currentClanDays = Math.max(0, Math.floor((nowDate.getTime() - matchingJoin.ts) / 86400000));
    } else {
      const anyMatch = parsedJl.find((e) => e.clanTag === currentClanTag && e.clanName);
      if (!currentClanName && anyMatch) currentClanName = anyMatch.clanName;
    }
  }

  // 3. 传奇联赛最高杯、最佳排名与官方累计战星
  const rawLegend = extractItems(legendHistory);
  let bestLegendTrophies = Math.max(
    0,
    Number(officialPlayer?.bestTrophies || 0) || 0,
    Number(officialPlayer?.trophies || 0) || 0
  );
  let bestLegendRank = null;
  let bestLegendDate = '';

  const officialBestRank = Number(officialPlayer?.legendStatistics?.bestSeason?.rank || 0);
  if (Number.isFinite(officialBestRank) && officialBestRank > 0) {
    bestLegendRank = officialBestRank;
  }

  for (const item of rawLegend) {
    if (!item || typeof item !== 'object') continue;
    const t = Math.max(0, Number(item.trophies ?? item.bestTrophies ?? 0) || 0);
    const seasonStr = String(item.season || item.seasonEnd || item.seasonStart || '');
    const ymMatch = /(\d{4}-\d{2})/.exec(seasonStr);
    const itemDate = ymMatch ? ymMatch[1] : (parseCoCTime(seasonStr) ? formatUtcDate(parseCoCTime(seasonStr)) : '');
    if (t > bestLegendTrophies) {
      bestLegendTrophies = t;
      bestLegendDate = itemDate || bestLegendDate;
    }
    const r = Number(item.rank ?? item.globalRank ?? 0);
    if (Number.isFinite(r) && r > 0 && (bestLegendRank === null || r < bestLegendRank)) {
      bestLegendRank = r;
      if (!bestLegendDate && itemDate) bestLegendDate = itemDate;
    }
  }

  const warStars = Math.max(0, Number(officialPlayer?.warStars || 0) || 0);

  // 4. 自动生成高光里程碑（按重要度排序，最多 6 条）
  const candidateMilestones = [];

  if (fastestTripleSec !== null && fastestTripleSec > 0) {
    const targetCn = fastestTripleTarget ? `${fastestTripleTarget.replace(/^TH/i, '')} 本` : '对手阵型';
    candidateMilestones.push({
      priority: 100,
      id: 'ms_fastest_triple',
      date: fastestTripleDate,
      icon: '⚡',
      title: `最快三星 ${fastestTripleSec} 秒平 ${targetCn}`,
      detail: fastestTripleOpp ? `对阵 ${fastestTripleOpp} 极速平推纪录` : '部落战公开纪录最快三星',
      tone: 'gold'
    });
  }

  if (maxTripleStreak >= 3) {
    candidateMilestones.push({
      priority: 95,
      id: 'ms_triple_streak',
      date: streakEndDate,
      icon: '🔥',
      title: `历史最长 ${maxTripleStreak} 连三`,
      detail: `公开战绩累计 ${totalAttacks} 刀 ${totalTriples} 三（三星率 ${tripleRate}%）`,
      tone: 'mythic'
    });
  }

  if (currentClanDays > 0 && currentClanTag) {
    const clanLabel = currentClanName || currentClanTag;
    candidateMilestones.push({
      priority: 90,
      id: 'ms_clan_tenure',
      date: currentClanJoinDate,
      icon: '🛡️',
      title: `${clanLabel}并肩 ${currentClanDays} 天`,
      detail: `自 ${currentClanJoinDate} 入盟并肩作战至今`,
      tone: 'emerald'
    });
  }

  if (warStars > 0) {
    candidateMilestones.push({
      priority: 85,
      id: 'ms_war_stars',
      date: '',
      icon: '⭐',
      title: `官方累计 ${warStars} 战星`,
      detail: warStars >= 2000
        ? '两千星传奇老将，部落战定海神针'
        : (warStars >= 1000 ? '步入千星老兵荣誉殿堂' : '稳步积累部落战荣誉战星'),
      tone: 'gold'
    });
  }

  if (bestLegendTrophies >= 5000 || bestLegendRank !== null) {
    candidateMilestones.push({
      priority: 80,
      id: 'ms_legend_peak',
      date: bestLegendDate,
      icon: '🏆',
      title: `传奇巅峰 ${bestLegendTrophies} 杯${bestLegendRank ? ` · 全球 #${bestLegendRank}` : ''}`,
      detail: '传奇联赛历史最高赛季纪录',
      tone: 'purple'
    });
  }

  if (totalTriples >= 10 || (totalAttacks >= 5 && tripleRate >= 60)) {
    candidateMilestones.push({
      priority: 75,
      id: 'ms_triple_rate',
      date: latestAttackDate,
      icon: '🎯',
      title: `公开战绩 ${totalTriples} 次三星 · 胜率 ${tripleRate}%`,
      detail: `近期 ${totalAttacks} 次部落战出刀火力输出稳定`,
      tone: 'purple'
    });
  }

  candidateMilestones.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return String(b.date || '').localeCompare(String(a.date || ''));
  });

  const autoMilestones = candidateMilestones.slice(0, 6).map(({ priority, ...rest }) => rest);

  return {
    playerTag: normPlayerTag,
    totalAttacks,
    totalTriples,
    tripleRate,
    maxTripleStreak,
    fastestTripleSec,
    fastestTripleTarget,
    currentClanTag,
    currentClanName,
    currentClanJoinDate,
    currentClanDays,
    bestLegendTrophies,
    bestLegendRank,
    warStars,
    autoMilestones
  };
}

/**
 * 生涯高光部分接口失败时，将成功子域的新值与失败子域的旧缓存无损合并：
 * - 战绩接口失败：沿用旧战绩字段及 ms_fastest_triple / ms_triple_streak / ms_triple_rate 里程碑
 * - 进退记录接口失败：优先保留官方最新 currentClanTag；仅当同部落或新值为空时沿用旧入盟日期、坚守天数与 ms_clan_tenure 里程碑
 * - 传奇历史接口失败：bestLegendTrophies 取新旧较大值（不覆盖官方最新更高杯数），沿用旧排名及 ms_legend_peak 里程碑
 */
export function mergePartialHighlightsWithPrev(
  fresh,
  prev,
  { warFailed = false, jlFailed = false, legendFailed = false } = {}
) {
  if (!fresh || typeof fresh !== 'object') return prev || null;
  if (!prev || typeof prev !== 'object') return { ...fresh };

  const merged = { ...fresh };

  if (warFailed) {
    merged.totalAttacks = prev.totalAttacks ?? fresh.totalAttacks;
    merged.totalTriples = prev.totalTriples ?? fresh.totalTriples;
    merged.tripleRate = prev.tripleRate ?? fresh.tripleRate;
    merged.maxTripleStreak = prev.maxTripleStreak ?? fresh.maxTripleStreak;
    merged.fastestTripleSec = prev.fastestTripleSec ?? fresh.fastestTripleSec;
    merged.fastestTripleTarget = prev.fastestTripleTarget ?? fresh.fastestTripleTarget;
  }

  const freshClanTag = normalizeTag(fresh.currentClanTag || '');
  const prevClanTag = normalizeTag(prev.currentClanTag || '');
  const sameClanOrUnknown = !freshClanTag || !prevClanTag || freshClanTag === prevClanTag;

  if (jlFailed) {
    merged.currentClanTag = freshClanTag || prevClanTag;
    merged.currentClanName =
      freshClanTag && freshClanTag !== prevClanTag
        ? fresh.currentClanName || ''
        : fresh.currentClanName || prev.currentClanName || '';
    if (sameClanOrUnknown) {
      merged.currentClanJoinDate = prev.currentClanJoinDate || fresh.currentClanJoinDate || '';
      merged.currentClanDays = prev.currentClanDays ?? fresh.currentClanDays ?? 0;
    } else {
      merged.currentClanJoinDate = '';
      merged.currentClanDays = 0;
    }
  }

  if (legendFailed) {
    merged.bestLegendTrophies = Math.max(
      Number(prev.bestLegendTrophies) || 0,
      Number(fresh.bestLegendTrophies) || 0
    );
    merged.bestLegendRank = prev.bestLegendRank ?? fresh.bestLegendRank ?? null;
  }

  const keepFromPrevIds = new Set([
    ...(warFailed ? ['ms_fastest_triple', 'ms_triple_streak', 'ms_triple_rate'] : []),
    ...(jlFailed && sameClanOrUnknown ? ['ms_clan_tenure'] : []),
    ...(legendFailed ? ['ms_legend_peak'] : [])
  ]);

  const prevMs = Array.isArray(prev.autoMilestones) ? prev.autoMilestones : [];
  const freshMs = Array.isArray(fresh.autoMilestones) ? fresh.autoMilestones : [];
  const msMap = new Map();
  freshMs.forEach((m) => {
    if (m && m.id) msMap.set(m.id, m);
  });
  prevMs.forEach((m) => {
    if (m && m.id && keepFromPrevIds.has(m.id) && !msMap.has(m.id)) {
      msMap.set(m.id, m);
    }
  });
  merged.autoMilestones = Array.from(msMap.values()).slice(0, 6);
  return merged;
}

/**
 * 评定 12 枚真实数据驱动荣誉勋章。
 */
export function evaluateHonorBadges({
  profile = null,
  progress8D = null,
  highlights = null,
  officialPlayer = null
} = {}) {
  const th = getTownHall(profile, officialPlayer);
  const heroInfo = extractHeroStats(profile, officialPlayer);
  const equipInfo = extractEquipmentStats(profile, officialPlayer);

  const highWalls = Math.max(0, Number(profile?.progressStats?.walls?.highLevelCount || 0) || 0);
  const hasWallData = Number(profile?.progressStats?.walls?.totalCount || 0) > 0;

  const totalAttacks = Math.max(0, Number(highlights?.totalAttacks || 0) || 0);
  const totalTriples = Math.max(0, Number(highlights?.totalTriples || 0) || 0);
  const tripleRate = Math.max(0, Number(highlights?.tripleRate || 0) || 0);
  const maxTripleStreak = Math.max(0, Number(highlights?.maxTripleStreak || 0) || 0);
  const rawFastest = highlights?.fastestTripleSec;
  const fastestTripleSec = rawFastest !== null && rawFastest !== undefined && Number(rawFastest) > 0
    ? Number(rawFastest)
    : null;
  const currentClanDays = Math.max(0, Number(highlights?.currentClanDays || 0) || 0);

  const bestTrophies = Math.max(
    0,
    Number(highlights?.bestLegendTrophies || 0) || 0,
    Number(officialPlayer?.bestTrophies || 0) || 0,
    Number(profile?.bestTrophies || 0) || 0
  );
  const warStars = Math.max(
    0,
    Number(highlights?.warStars || 0) || 0,
    Number(officialPlayer?.warStars || 0) || 0,
    Number(profile?.warStars || 0) || 0
  );

  const hasMythic = equipInfo.mythicCount > 0;
  const tripleCenturionUnlocked = totalTriples >= 30 || (totalAttacks >= 10 && tripleRate >= 65);
  const tripleCenturionPct = tripleCenturionUnlocked
    ? 100
    : Math.max(
        clampPct((totalTriples / 30) * 100),
        totalAttacks >= 10 ? clampPct((tripleRate / 65) * 100) : 0
      );

  const speedRunnerUnlocked = fastestTripleSec !== null && fastestTripleSec <= 95;
  const speedRunnerPct = speedRunnerUnlocked
    ? 100
    : (fastestTripleSec !== null ? clampPct((95 / fastestTripleSec) * 100) : 0);

  return [
    {
      id: 'queen_100',
      icon: '👑',
      name: '百级女王',
      tier: 'gold',
      unlocked: heroInfo.aqLevel >= 100,
      progressPct: clampPct((heroInfo.aqLevel / 100) * 100),
      progressText: heroInfo.aqLevel > 0 ? `Lv.${heroInfo.aqLevel}/100` : '未同步',
      requirement: '弓箭女皇达到 100 级'
    },
    {
      id: 'six_heroes_elite',
      icon: '⚔️',
      name: '六王宗师',
      tier: 'gold',
      unlocked: heroInfo.levelSum >= 420,
      progressPct: clampPct((heroInfo.levelSum / 420) * 100),
      progressText: heroInfo.levelSum > 0 ? `${heroInfo.levelSum}/420 级` : '未同步',
      requirement: '主世界六王总等级 ≥ 420 级'
    },
    {
      id: 'blizzard_axe',
      icon: '🪓',
      name: '神话战斧',
      tier: 'mythic',
      unlocked: hasMythic,
      progressPct: hasMythic ? 100 : 0,
      progressText: hasMythic
        ? (equipInfo.axeLevel > 0 ? `Lv.${equipInfo.axeLevel} 已拥有` : '已拥有')
        : '未解锁',
      requirement: '拥有神话装备（暴雪战斧）'
    },
    {
      id: 'epic_collector',
      icon: '💎',
      name: '史诗收藏家',
      tier: 'purple',
      unlocked: equipInfo.readyEpics >= 8,
      progressPct: clampPct((equipInfo.readyEpics / 8) * 100),
      progressText: equipInfo.hasData ? `${equipInfo.readyEpics}/8 件成型` : '未同步',
      requirement: '拥有 ≥ 8 件 18 级以上成型史诗装备'
    },
    {
      id: 'wall_grinder',
      icon: '🧱',
      name: '刷墙狂魔',
      tier: 'emerald',
      unlocked: highWalls >= 200,
      progressPct: clampPct((highWalls / 200) * 100),
      progressText: hasWallData ? `${highWalls}/200 块` : '导 JSON 解锁',
      requirement: '拥有 ≥ 200 块当本高阶城墙'
    },
    {
      id: 'th19_pioneer',
      icon: '🏰',
      name: '十九本先锋',
      tier: 'mythic',
      unlocked: th >= 19,
      progressPct: clampPct((th / 19) * 100),
      progressText: th > 0 ? `TH${th}/19` : '未同步',
      requirement: '大本营升级至 19 本'
    },
    {
      id: 'triple_centurion',
      icon: '🎯',
      name: '三星猎手',
      tier: 'gold',
      unlocked: tripleCenturionUnlocked,
      progressPct: tripleCenturionPct,
      progressText: totalAttacks > 0 ? `${totalTriples} 三 · ${tripleRate}%` : '拉取高光解锁',
      requirement: '公开战绩 ≥ 30 次三星，或 ≥ 10 刀三星率 ≥ 65%'
    },
    {
      id: 'speed_runner',
      icon: '⚡',
      name: '速推大师',
      tier: 'purple',
      unlocked: speedRunnerUnlocked,
      progressPct: speedRunnerPct,
      progressText: fastestTripleSec !== null ? `最快 ${fastestTripleSec} 秒` : '拉取高光解锁',
      requirement: '部落战单场 ≤ 95 秒完成三星'
    },
    {
      id: 'streak_king',
      icon: '🔥',
      name: '连三战神',
      tier: 'mythic',
      unlocked: maxTripleStreak >= 5,
      progressPct: clampPct((maxTripleStreak / 5) * 100),
      progressText: maxTripleStreak > 0 ? `最高 ${maxTripleStreak}/5 连三` : '拉取高光解锁',
      requirement: '部落战达成 ≥ 5 场连续三星'
    },
    {
      id: 'clan_veteran',
      icon: '🌳',
      name: '部落常青树',
      tier: 'emerald',
      unlocked: currentClanDays >= 90,
      progressPct: clampPct((currentClanDays / 90) * 100),
      progressText: currentClanDays > 0 ? `${currentClanDays}/90 天` : '拉取高光解锁',
      requirement: '在当前所属部落连续坚守 ≥ 90 天'
    },
    {
      id: 'legend_hall',
      icon: '🏆',
      name: '传奇殿堂',
      tier: 'purple',
      unlocked: bestTrophies >= 5000,
      progressPct: clampPct((bestTrophies / 5000) * 100),
      progressText: bestTrophies > 0 ? `${bestTrophies}/5000 杯` : '待冲传奇',
      requirement: '历史最高奖杯达到 ≥ 5000 杯传奇联赛'
    },
    {
      id: 'war_star_hero',
      icon: '⭐',
      name: '千星老兵',
      tier: 'gold',
      unlocked: warStars >= 1000,
      progressPct: clampPct((warStars / 1000) * 100),
      progressText: warStars > 0 ? `${warStars}/1000 战星` : '同步档案解锁',
      requirement: '官方累计部落战星数 ≥ 1000 ★'
    }
  ];
}

/**
 * 基于村庄发育、生涯高光与已解锁勋章生成高爽感中文称号与副标签。
 */
export function generateChiefTitle({
  profile = null,
  progress8D = null,
  highlights = null,
  badges = []
} = {}) {
  const th = getTownHall(profile, null);
  const overallPct = clampPct(progress8D?.overallPct ?? 0);
  const badgeList = Array.isArray(badges) ? badges : [];
  const unlockedSet = new Set(badgeList.filter((b) => b && b.unlocked).map((b) => b.id));
  const unlockedCount = unlockedSet.size;

  const hasMythic = unlockedSet.has('blizzard_axe');
  const hasSixHeroes = unlockedSet.has('six_heroes_elite');
  const hasStreak = unlockedSet.has('streak_king');
  const hasSpeed = unlockedSet.has('speed_runner');
  const hasTriple = unlockedSet.has('triple_centurion');
  const hasLegend = unlockedSet.has('legend_hall');
  const hasWarStar = unlockedSet.has('war_star_hero');
  const hasVeteran = unlockedSet.has('clan_veteran');
  const hasWall = unlockedSet.has('wall_grinder');
  const hasEpic = unlockedSet.has('epic_collector');

  let prefix = '部落首领';
  if (th >= 19 && hasMythic) prefix = '19本神话战斧';
  else if (th >= 19 && overallPct >= 85) prefix = '19本满防宗师';
  else if (th >= 19 && hasSixHeroes) prefix = '19本六王统帅';
  else if (th >= 19) prefix = '19本先驱首领';
  else if (th >= 16 && hasMythic) prefix = `${th}本神话战斧`;
  else if (th >= 16) prefix = `${th}本高本中坚`;
  else if (th > 0) prefix = `${th}本进阶首领`;

  let suffix = '荣耀远征新星';
  if (hasStreak) suffix = '铁血三星引擎';
  else if (hasSpeed) suffix = '极速平推收割者';
  else if (hasTriple) suffix = '百战三星猎手';
  else if (hasLegend) suffix = '传奇殿堂名宿';
  else if (hasWarStar) suffix = '千星不败老将';
  else if (hasVeteran) suffix = '部落忠魂常青树';
  else if (hasWall) suffix = '无尽刷墙铁壁';
  else if (hasEpic) suffix = '全装武装指挥官';

  let tone = 'emerald';
  if (hasMythic || unlockedCount >= 8) tone = 'mythic';
  else if (unlockedCount >= 5 || overallPct >= 75) tone = 'gold';
  else if (unlockedCount >= 3 || th >= 17) tone = 'purple';

  const subtitleParts = [];
  if (badgeList.length > 0) {
    subtitleParts.push(`已点亮 ${unlockedCount}/${badgeList.length} 枚荣誉勋章`);
  }
  if (overallPct > 0) {
    subtitleParts.push(`综合满本率 ${overallPct}%`);
  }
  if (Number(highlights?.warStars) > 0) {
    subtitleParts.push(`${Number(highlights.warStars)} 战星`);
  }

  const subtitle = subtitleParts.length > 0
    ? subtitleParts.join(' · ')
    : '导入村庄 JSON 或拉取生涯高光，解锁专属荣誉称号';

  return {
    title: `${prefix} · ${suffix}`,
    subtitle,
    tone
  };
}
