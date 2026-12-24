/**
 * 部落冲突综合计算器核心引擎（纯函数 ES Module）
 * 覆盖：
 * 1. 咏王火球 + 地震 + 闪电组合秒杀计算器
 * 2. 女王巨箭一箭穿射档位分析器
 * 3. 闰土火箭长矛斩杀发数计算器
 * 4. 英雄装备矿石（闪亮/璀璨/星辉）消耗与攒矿天数估算
 * 5. 联赛锤子 vs 建筑师药水 性价比对比计算器（6 工人 9 天临界点）
 * 6. 村庄 JSON 在建队列耗时统计与用书/用锤推荐
 */

import {
  LIGHTNING_DAMAGE,
  EARTHQUAKE_PERCENT,
  BUILDINGS,
  getEarthquakeTotalPercent,
  calcEarthquakeDamage
} from './zap-quake.js?v=20261224-16';
import { formatSeconds } from './village-parser.js?v=20261224-16';

/** 咏王史诗装备「火球」Lv.1–Lv.27 官方伤害表 */
export const FIREBALL_DAMAGE = Object.freeze({
  1: 1500, 2: 1550, 3: 1650, 4: 1700, 5: 1800, 6: 1900,
  7: 1950, 8: 2050, 9: 2200, 10: 2250, 11: 2350, 12: 2500,
  13: 2550, 14: 2650, 15: 2800, 16: 2850, 17: 2950, 18: 3100,
  19: 3150, 20: 3250, 21: 3400, 22: 3450, 23: 3550, 24: 3700,
  25: 3800, 26: 3950, 27: 4100
});

/** 弓箭女皇普通装备「巨箭」Lv.1–Lv.18 官方伤害表 */
export const GIANT_ARROW_DAMAGE = Object.freeze({
  1: 500, 2: 550, 3: 650, 4: 700, 5: 750, 6: 850,
  7: 900, 8: 950, 9: 1050, 10: 1150, 11: 1250, 12: 1500,
  13: 1550, 14: 1650, 15: 1750, 16: 1800, 17: 1850, 18: 1950
});

/** 飞盾战神（闰土）史诗装备「火箭长矛」Lv.1–Lv.27 数据（Lv18=8发，Lv27=10发） */
const ROCKET_SPEAR_RAW = [
  [1, 200, 5], [2, 210, 5], [3, 220, 5], [4, 230, 5], [5, 240, 5],
  [6, 250, 6], [7, 260, 6], [8, 270, 6], [9, 280, 6], [10, 290, 6], [11, 300, 6],
  [12, 310, 7], [13, 320, 7], [14, 330, 7], [15, 340, 7], [16, 350, 7], [17, 360, 7],
  [18, 370, 8], [19, 380, 8], [20, 390, 8], [21, 400, 8], [22, 410, 8], [23, 420, 8],
  [24, 430, 9], [25, 440, 9], [26, 450, 9],
  [27, 460, 10]
];

export const ROCKET_SPEAR_DATA = Object.freeze(
  Object.fromEntries(
    ROCKET_SPEAR_RAW.map(([lv, bonusDamage, shots]) => [
      lv,
      Object.freeze({
        bonusDamage,
        shots,
        totalBonusDamage: bonusDamage * shots
      })
    ])
  )
);

/** 普通英雄装备 Lv.1–Lv.18 官方升级矿石消耗表（升满累计：27260 闪亮 / 1920 璀璨 / 0 星辉） */
export const COMMON_ORE_TABLE = Object.freeze([
  { level: 1, shiny: 0, glowy: 0, starry: 0 },
  { level: 2, shiny: 120, glowy: 0, starry: 0 },
  { level: 3, shiny: 240, glowy: 20, starry: 0 },
  { level: 4, shiny: 400, glowy: 0, starry: 0 },
  { level: 5, shiny: 600, glowy: 0, starry: 0 },
  { level: 6, shiny: 840, glowy: 100, starry: 0 },
  { level: 7, shiny: 1120, glowy: 0, starry: 0 },
  { level: 8, shiny: 1440, glowy: 0, starry: 0 },
  { level: 9, shiny: 1800, glowy: 200, starry: 0 },
  { level: 10, shiny: 1900, glowy: 0, starry: 0 },
  { level: 11, shiny: 2000, glowy: 0, starry: 0 },
  { level: 12, shiny: 2100, glowy: 400, starry: 0 },
  { level: 13, shiny: 2200, glowy: 0, starry: 0 },
  { level: 14, shiny: 2300, glowy: 0, starry: 0 },
  { level: 15, shiny: 2400, glowy: 600, starry: 0 },
  { level: 16, shiny: 2500, glowy: 0, starry: 0 },
  { level: 17, shiny: 2600, glowy: 0, starry: 0 },
  { level: 18, shiny: 2700, glowy: 600, starry: 0 }
]);

/** 史诗英雄装备 Lv.1–Lv.27 官方升级矿石消耗表（升满累计：56060 闪亮 / 3720 璀璨 / 480 星辉） */
export const EPIC_ORE_TABLE = Object.freeze([
  { level: 1, shiny: 0, glowy: 0, starry: 0 },
  { level: 2, shiny: 120, glowy: 0, starry: 0 },
  { level: 3, shiny: 240, glowy: 20, starry: 0 },
  { level: 4, shiny: 400, glowy: 0, starry: 0 },
  { level: 5, shiny: 600, glowy: 0, starry: 0 },
  { level: 6, shiny: 840, glowy: 100, starry: 0 },
  { level: 7, shiny: 1120, glowy: 0, starry: 0 },
  { level: 8, shiny: 1440, glowy: 0, starry: 0 },
  { level: 9, shiny: 1800, glowy: 200, starry: 10 },
  { level: 10, shiny: 1900, glowy: 0, starry: 0 },
  { level: 11, shiny: 2000, glowy: 0, starry: 0 },
  { level: 12, shiny: 2100, glowy: 400, starry: 20 },
  { level: 13, shiny: 2200, glowy: 0, starry: 0 },
  { level: 14, shiny: 2300, glowy: 0, starry: 0 },
  { level: 15, shiny: 2400, glowy: 600, starry: 30 },
  { level: 16, shiny: 2500, glowy: 0, starry: 0 },
  { level: 17, shiny: 2600, glowy: 0, starry: 0 },
  { level: 18, shiny: 2700, glowy: 600, starry: 50 },
  { level: 19, shiny: 2800, glowy: 0, starry: 0 },
  { level: 20, shiny: 2900, glowy: 0, starry: 0 },
  { level: 21, shiny: 3000, glowy: 600, starry: 100 },
  { level: 22, shiny: 3100, glowy: 0, starry: 0 },
  { level: 23, shiny: 3200, glowy: 0, starry: 0 },
  { level: 24, shiny: 3300, glowy: 600, starry: 120 },
  { level: 25, shiny: 3400, glowy: 0, starry: 0 },
  { level: 26, shiny: 3500, glowy: 0, starry: 0 },
  { level: 27, shiny: 3600, glowy: 600, starry: 150 }
]);

/** 常见段位每日胜利之星矿石产出表 */
export const LEAGUE_DAILY_ORE = Object.freeze([
  { id: 'legend', label: '传奇联赛', shiny: 1000, glowy: 54, starry: 0 },
  { id: 'titan_1', label: '泰坦杯 I', shiny: 925, glowy: 50, starry: 0 },
  { id: 'titan_2', label: '泰坦杯 II', shiny: 850, glowy: 46, starry: 0 },
  { id: 'titan_3', label: '泰坦杯 III', shiny: 775, glowy: 42, starry: 0 },
  { id: 'champion_1', label: '冠军杯 I', shiny: 700, glowy: 38, starry: 0 },
  { id: 'champion_2', label: '冠军杯 II', shiny: 625, glowy: 34, starry: 0 },
  { id: 'champion_3', label: '冠军杯 III', shiny: 550, glowy: 30, starry: 0 },
  { id: 'master_1', label: '大师杯 I', shiny: 500, glowy: 26, starry: 0 },
  { id: 'crystal_1', label: '水晶杯 I', shiny: 375, glowy: 18, starry: 0 }
]);

/** 巨箭常见补充目标（zap-quake.js 未收录但巨箭最常关注的法术塔与战备工人小屋） */
const EXTRA_GIANT_ARROW_TARGETS = Object.freeze([
  {
    id: 'spell_tower',
    name: '法术塔',
    levels: [
      { level: 1, hp: 2500 },
      { level: 2, hp: 2800 },
      { level: 3, hp: 3100 }
    ]
  },
  {
    id: 'builder_hut',
    name: '战备工人小屋',
    levels: [
      { level: 2, hp: 1000 },
      { level: 3, hp: 1200 },
      { level: 4, hp: 1400 },
      { level: 5, hp: 1600 },
      { level: 6, hp: 1800 },
      { level: 7, hp: 1950 },
      { level: 8, hp: 2100 }
    ]
  }
]);

const GIANT_ARROW_PRIORITY = Object.freeze({
  air_defense: 1,
  air_sweeper: 2,
  builder_hut: 3,
  spell_tower: 4
});

// 部落战高本单场胜利基准矿石收益（失败减半）
const WAR_WIN_REWARD = Object.freeze({
  shiny: 2220,
  glowy: 78,
  starry: 12
});

function toFiniteNumber(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function clampInt(value, min, max, fallback) {
  const num = Math.trunc(toFiniteNumber(value, fallback));
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function clampNumber(value, min, max, fallback) {
  const num = toFiniteNumber(value, fallback);
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function roundDecimal(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * 1. 咏王火球 + 地震 + 闪电组合秒杀计算器
 */
export function calcFireballPlan({
  targetHp = 0,
  fireballLevel = 27,
  eqLevel = 8,
  lightningLevel = 14
} = {}) {
  const hp = Math.max(0, Math.floor(toFiniteNumber(targetHp, 0)));
  const fbLv = clampInt(fireballLevel, 1, 27, 27);
  const eqLv = clampInt(eqLevel, 1, 8, 8);
  const zapLv = clampInt(lightningLevel, 1, 14, 14);

  const fireballDamage = FIREBALL_DAMAGE[fbLv];
  const eqPercent = EARTHQUAKE_PERCENT[eqLv];
  const singleLightningDamage = LIGHTNING_DAMAGE[zapLv];

  const plans = [];
  for (let eqCount = 0; eqCount <= 4; eqCount += 1) {
    // 复用 zap-quake.js 的地震递减公式 (1, 1/3, 1/5, 1/7) 与 IEEE-754 安全取整
    const eqTotalPct = getEarthquakeTotalPercent(eqLv, eqCount);
    const eqDamage = eqCount === 0 || hp === 0
      ? 0
      : Math.floor(hp * eqTotalPct + 1e-9);

    const remainingHp = Math.max(0, hp - fireballDamage - eqDamage);
    const lightningCount = remainingHp === 0 ? 0 : Math.ceil(remainingHp / singleLightningDamage);
    const totalLightningDamage = lightningCount * singleLightningDamage;
    const totalDamage = hp === 0 ? fireballDamage : fireballDamage + eqDamage + totalLightningDamage;
    const overkill = hp === 0 ? 0 : Math.max(0, totalDamage - hp);
    const spellSpace = eqCount + lightningCount;
    const killable = hp === 0 ? true : totalDamage >= hp;

    plans.push({
      eqCount,
      lightningCount,
      eqDamage,
      fireballDamage,
      lightningDamage: totalLightningDamage,
      totalDamage,
      overkill,
      spellSpace,
      killable,
      recommended: false
    });
  }

  // 按总法术空间最少、溢出最小、地震瓶数最少选出最优方案
  let bestIndex = 0;
  for (let i = 1; i < plans.length; i += 1) {
    const cur = plans[i];
    const best = plans[bestIndex];
    if (
      cur.spellSpace < best.spellSpace ||
      (cur.spellSpace === best.spellSpace && cur.overkill < best.overkill) ||
      (cur.spellSpace === best.spellSpace && cur.overkill === best.overkill && cur.eqCount < best.eqCount)
    ) {
      bestIndex = i;
    }
  }
  plans[bestIndex].recommended = true;
  const bestPlan = plans[bestIndex];
  const instantKill = hp > 0 && fireballDamage >= hp;

  return {
    targetHp: hp,
    fireballLevel: fbLv,
    eqLevel: eqLv,
    lightningLevel: zapLv,
    fireballDamage,
    eqPercent,
    lightningDamage: singleLightningDamage,
    instantKill,
    bestPlan,
    plans
  };
}

/**
 * 2. 女王巨箭目标秒杀档位计算器
 */
export function calcGiantArrowTargets({
  arrowLevel = 18,
  buildings = BUILDINGS,
  includeExtraTargets = true
} = {}) {
  const lv = clampInt(arrowLevel, 1, 18, 18);
  const arrowDamage = GIANT_ARROW_DAMAGE[lv];

  const sourceList = Array.isArray(buildings) ? buildings : BUILDINGS;

  // 按显式参数 includeExtraTargets 补齐法术塔与战备工人小屋，并去重
  const mergedMap = new Map();
  for (const item of sourceList) {
    if (item && item.id && Array.isArray(item.levels) && item.levels.length > 0) {
      mergedMap.set(item.id, item);
    }
  }
  if (includeExtraTargets) {
    for (const extra of EXTRA_GIANT_ARROW_TARGETS) {
      if (!mergedMap.has(extra.id)) {
        mergedMap.set(extra.id, extra);
      }
    }
  }

  const orderedTargets = Array.from(mergedMap.values()).sort((a, b) => {
    const pa = GIANT_ARROW_PRIORITY[a.id] ?? 99;
    const pb = GIANT_ARROW_PRIORITY[b.id] ?? 99;
    return pa - pb;
  });

  const results = orderedTargets.map((building) => {
    const sortedLevels = [...building.levels]
      .map((l) => ({ level: Number(l.level), hp: Number(l.hp) }))
      .filter((l) => Number.isFinite(l.level) && Number.isFinite(l.hp))
      .sort((a, b) => a.level - b.level);

    if (sortedLevels.length === 0) {
      return {
        id: building.id,
        name: building.name || building.id,
        maxKilledLevel: 0,
        maxKilledHp: 0,
        maxLevel: 0,
        maxHp: 0,
        canKillMax: false,
        gapToMax: 0
      };
    }

    let maxKilledLevel = 0;
    let maxKilledHp = 0;
    for (const entry of sortedLevels) {
      if (entry.hp <= arrowDamage) {
        maxKilledLevel = entry.level;
        maxKilledHp = entry.hp;
      }
    }

    const top = sortedLevels[sortedLevels.length - 1];
    const canKillMax = arrowDamage >= top.hp;
    const gapToMax = Math.max(0, top.hp - arrowDamage);

    return {
      id: building.id,
      name: building.name || building.id,
      maxKilledLevel,
      maxKilledHp,
      maxLevel: top.level,
      maxHp: top.hp,
      canKillMax,
      gapToMax
    };
  });

  return {
    arrowLevel: lv,
    arrowDamage,
    results
  };
}

/**
 * 3. 闰土火箭长矛斩杀发数计算器
 */
export function calcRocketSpearShots({
  targetHp = 0,
  spearLevel = 27,
  championDps = 620
} = {}) {
  const hp = Math.max(0, Math.floor(toFiniteNumber(targetHp, 0)));
  const lv = clampInt(spearLevel, 1, 27, 27);
  const safeDps = Math.max(0, toFiniteNumber(championDps, 620));
  const spear = ROCKET_SPEAR_DATA[lv];

  // 闰土攻击间隔约 1.2s，单发普攻伤害 = DPS * 1.2，叠加火箭长矛每发额外伤害
  const baseShotDamage = Math.round(safeDps * 1.2);
  const perShotDamage = baseShotDamage + spear.bonusDamage;
  const shotsAvailable = spear.shots;

  let shotsNeeded;
  if (hp === 0) {
    shotsNeeded = 0;
  } else if (perShotDamage <= 0) {
    shotsNeeded = Infinity;
  } else {
    shotsNeeded = Math.ceil(hp / perShotDamage);
  }

  const canKill = hp === 0 ? true : shotsNeeded <= shotsAvailable;
  const totalDamage = perShotDamage * shotsAvailable;
  const remainingHp = canKill ? 0 : Math.max(0, hp - totalDamage);
  const leftoverShots = canKill ? Math.max(0, shotsAvailable - shotsNeeded) : 0;

  return {
    spearLevel: lv,
    perShotDamage,
    shotsAvailable,
    shotsNeeded,
    canKill,
    remainingHp,
    leftoverShots
  };
}

/**
 * 4. 英雄装备矿石升级消耗与天数估算
 */
export function calcOreUpgradeCost({
  rarity = 'epic',
  fromLevel = 1,
  toLevel,
  leagueId = 'legend',
  warsPerWeek = 3,
  warWinRate = 0.6
} = {}) {
  const normalizedRarity = rarity === 'common' ? 'common' : 'epic';
  const table = normalizedRarity === 'common' ? COMMON_ORE_TABLE : EPIC_ORE_TABLE;
  const maxLevel = normalizedRarity === 'common' ? 18 : 27;

  const safeFrom = clampInt(fromLevel, 1, maxLevel, 1);
  const safeTo = toLevel === undefined || toLevel === null
    ? maxLevel
    : clampInt(toLevel, 1, maxLevel, maxLevel);

  const league = LEAGUE_DAILY_ORE.find((item) => item.id === leagueId) || LEAGUE_DAILY_ORE[0];
  const safeWarsPerWeek = clampNumber(warsPerWeek, 0, 7, 3);
  const safeWinRate = clampNumber(warWinRate, 0, 1, 0.6);

  // 单场部落战期望收益（胜 100%，负 50%）
  const warExpectFactor = 0.5 + 0.5 * safeWinRate;
  const dailyShinyRaw =
    league.shiny + (safeWarsPerWeek * WAR_WIN_REWARD.shiny * warExpectFactor) / 7;
  const dailyGlowyRaw =
    league.glowy + (safeWarsPerWeek * WAR_WIN_REWARD.glowy * warExpectFactor) / 7;
  const dailyStarryRaw =
    league.starry + (safeWarsPerWeek * WAR_WIN_REWARD.starry * warExpectFactor) / 7;
  const dailyShiny = roundDecimal(dailyShinyRaw, 1);
  const dailyGlowy = roundDecimal(dailyGlowyRaw, 1);
  const dailyStarry = roundDecimal(dailyStarryRaw, 2);

  if (safeFrom >= safeTo) {
    return {
      rarity: normalizedRarity,
      fromLevel: safeFrom,
      toLevel: safeTo,
      shiny: 0,
      glowy: 0,
      starry: 0,
      dailyShiny,
      dailyGlowy,
      dailyStarry,
      daysShiny: 0,
      daysGlowy: 0,
      daysStarry: 0,
      bottleneck: 'none',
      bottleneckLabel: '无需升级',
      estimatedDays: 0
    };
  }

  let shiny = 0;
  let glowy = 0;
  let starry = 0;
  for (const row of table) {
    if (row.level > safeFrom && row.level <= safeTo) {
      shiny += row.shiny;
      glowy += row.glowy;
      starry += row.starry;
    }
  }

  const calcDays = (needed, daily) => {
    if (needed <= 0) return 0;
    if (daily <= 0) return Infinity;
    return Math.ceil(needed / daily - 1e-9);
  };

  const daysShiny = calcDays(shiny, dailyShinyRaw);
  const daysGlowy = calcDays(glowy, dailyGlowyRaw);
  const daysStarry = calcDays(starry, dailyStarryRaw);

  const estimatedDays = Math.max(daysShiny, daysGlowy, daysStarry);

  let bottleneck = 'none';
  let bottleneckLabel = '无需升级';
  if (estimatedDays > 0) {
    if (daysStarry >= daysGlowy && daysStarry >= daysShiny && daysStarry > 0) {
      bottleneck = 'starry';
      bottleneckLabel = Number.isFinite(daysStarry)
        ? '星辉矿石（建议保持部落战频率并每周兑换商人星辉）'
        : '星辉矿石（当前未参与部落战，缺乏稳定星辉来源）';
    } else if (daysGlowy >= daysShiny && daysGlowy > 0) {
      bottleneck = 'glowy';
      bottleneckLabel = '璀璨矿石（建议稳住高段位每日胜利之星）';
    } else {
      bottleneck = 'shiny';
      bottleneckLabel = '闪亮矿石（坚持每日胜利之星即可缓解）';
    }
  }

  return {
    rarity: normalizedRarity,
    fromLevel: safeFrom,
    toLevel: safeTo,
    shiny,
    glowy,
    starry,
    dailyShiny,
    dailyGlowy,
    dailyStarry,
    daysShiny,
    daysGlowy,
    daysStarry,
    bottleneck,
    bottleneckLabel,
    estimatedDays
  };
}

/**
 * 5. 联赛锤子 vs 建筑师药水 性价比计算器
 * 1 瓶药水 1 小时 10 倍速 = 净省 9 小时 × 工人数
 * 120 奖章 = 4 瓶药水 = 净省 36 × builders 小时（6 工人正好 216 小时 = 9 天临界点）
 */
export function calcHammerVsPotion({
  upgradeDays = 10,
  builders = 6,
  apprenticeLevel = 0,
  hammerCost = 120,
  potionCost = 30
} = {}) {
  const safeDays = Math.max(0, toFiniteNumber(upgradeDays, 10));
  const safeBuilders = clampInt(builders, 1, 6, 6);
  const safeApprentice = clampInt(apprenticeLevel, 0, 8, 0);
  const safeHammerCost = Math.max(1, toFiniteNumber(hammerCost, 120));
  const safePotionCost = Math.max(1, toFiniteNumber(potionCost, 30));

  const upgradeHours = roundDecimal(safeDays * 24, 2);
  const apprenticeHoursPerDay = safeApprentice;
  const potionSavedHoursPerBuy = 9 * safeBuilders;
  const potionsCountEquivalent = roundDecimal(safeHammerCost / safePotionCost, 2);
  const potionsEquivalentHours = roundDecimal(
    (safeHammerCost / safePotionCost) * potionSavedHoursPerBuy,
    2
  );
  const breakEvenDays = roundDecimal(potionsEquivalentHours / 24, 2);
  const savedHoursDiff = roundDecimal(upgradeHours - potionsEquivalentHours, 2);

  let recommendation;
  if (Math.abs(savedHoursDiff) < 1e-6) {
    recommendation = 'tie';
  } else if (savedHoursDiff > 0) {
    recommendation = 'hammer';
  } else {
    recommendation = 'potion';
  }

  const apprenticeNote = apprenticeHoursPerDay > 0
    ? `（若将该升级挂 Lv.${safeApprentice} 建筑工人学徒，实际日历等待约 ${roundDecimal(upgradeHours / (24 + apprenticeHoursPerDay), 1)} 天）`
    : '';

  let summary;
  if (recommendation === 'hammer') {
    summary = `推荐换锤子：本次升级耗时 ${safeDays} 天（${upgradeHours}h），高于 ${safeBuilders} 工人临界线 ${breakEvenDays} 天，比换 ${potionsCountEquivalent} 瓶建筑师药水多省 ${savedHoursDiff} 工人小时${apprenticeNote}。`;
  } else if (recommendation === 'potion') {
    summary = `推荐换建筑师药水：${safeBuilders} 工人满负荷时 ${potionsCountEquivalent} 瓶药水共净省 ${potionsEquivalentHours} 工人小时（${breakEvenDays} 天），比单秒本次升级多省 ${Math.abs(savedHoursDiff)} 工人小时${apprenticeNote}。`;
  } else {
    summary = `恰好打平（临界点 ${breakEvenDays} 天）：锤子与 ${potionsCountEquivalent} 瓶建筑师药水均净省 ${potionsEquivalentHours} 工人小时，缺资源或急需解锁关键进攻建筑时优先锤子${apprenticeNote}。`;
  }

  return {
    upgradeDays: safeDays,
    upgradeHours,
    builders: safeBuilders,
    apprenticeHoursPerDay,
    potionSavedHoursPerBuy,
    potionsCountEquivalent,
    potionsEquivalentHours,
    breakEvenDays,
    recommendation,
    savedHoursDiff,
    summary
  };
}

/**
 * 6. 村庄导出 JSON 在建队列耗时统计与用书/用锤建议
 * 同时兼容 village-parser.js 的真实字段 (activeUpgrades / underleveledDefenses / readyEpics)
 * 以及别名字段 (activeTimers / weakDefenses / ownedEquipments)
 */
export function summarizeVillageTimers(parsedVillage) {
  if (!parsedVillage || typeof parsedVillage !== 'object') {
    return {
      hasVillage: false,
      activeCount: 0,
      maxTimerSeconds: 0,
      totalTimerSeconds: 0,
      topUpgrades: [],
      bookRecommendation: '尚未导入村庄 JSON，粘贴游戏导出数据后可自动分析最值得使用魔法书/锤子的在建项目。'
    };
  }

  const rawTimers = Array.isArray(parsedVillage.activeUpgrades)
    ? parsedVillage.activeUpgrades
    : Array.isArray(parsedVillage.activeTimers)
      ? parsedVillage.activeTimers
      : [];

  const weakDefenses = Array.isArray(parsedVillage.underleveledDefenses)
    ? parsedVillage.underleveledDefenses
    : Array.isArray(parsedVillage.weakDefenses)
      ? parsedVillage.weakDefenses
      : [];

  const ownedEquipments = Array.isArray(parsedVillage.readyEpics)
    ? parsedVillage.readyEpics
    : Array.isArray(parsedVillage.ownedEquipments)
      ? parsedVillage.ownedEquipments
      : [];

  const hasVillage = Boolean(
    parsedVillage.townHall ||
    parsedVillage.tag ||
    rawTimers.length > 0 ||
    weakDefenses.length > 0 ||
    ownedEquipments.length > 0 ||
    (Array.isArray(parsedVillage.heroes) && parsedVillage.heroes.length > 0)
  );

  if (!hasVillage) {
    return {
      hasVillage: false,
      activeCount: 0,
      maxTimerSeconds: 0,
      totalTimerSeconds: 0,
      topUpgrades: [],
      bookRecommendation: '尚未检测到有效的村庄数据，请先导入游戏内导出的村庄 JSON。'
    };
  }

  const normalized = rawTimers
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const timerSeconds = Math.max(
        0,
        Math.floor(toFiniteNumber(item.timerSec ?? item.timerSeconds ?? item.timer, 0))
      );
      if (timerSeconds <= 0) return null;
      return {
        kind: item.kind || 'building',
        name: item.name || '未命名项目',
        fromLevel: Number.isFinite(Number(item.fromLevel)) ? Number(item.fromLevel) : 0,
        toLevel: Number.isFinite(Number(item.toLevel)) ? Number(item.toLevel) : 0,
        timerSeconds,
        timerText: item.timerText || formatSeconds(timerSeconds),
        days: roundDecimal(timerSeconds / 86400, 1),
        boosted: Boolean(item.boosted)
      };
    })
    .filter(Boolean);

  const activeCount = normalized.length;
  const totalTimerSeconds = normalized.reduce((sum, item) => sum + item.timerSeconds, 0);
  const maxTimerSeconds = activeCount > 0
    ? Math.max(...normalized.map((item) => item.timerSeconds))
    : 0;

  // 按剩余耗时降序排列，取前 5 项最耗时在建项目
  const topUpgrades = [...normalized]
    .sort((a, b) => b.timerSeconds - a.timerSeconds)
    .slice(0, 5);

  const weakTip = weakDefenses.length > 0
    ? ` 另检测到 ${weakDefenses.length} 类短板防御，空出工人后建议优先补齐。`
    : '';

  let bookRecommendation;
  if (activeCount === 0) {
    bookRecommendation = `当前没有进行中的升级队列，建议尽快安排空闲工人开工。${weakTip}`.trim();
  } else {
    const longest = topUpgrades[0];
    const bookKind =
      longest.kind === 'hero'
        ? '英雄之书'
        : longest.kind === 'lab'
          ? '战斗之书 / 法术之书'
          : '建筑之书 / 建筑之锤';

    if (longest.days >= 9) {
      bookRecommendation = `强烈建议对「${longest.name}」（剩余 ${longest.timerText}，约 ${longest.days} 天）使用${bookKind}，已超过 6 工人药水 9 天临界线。${weakTip}`.trim();
    } else if (longest.days >= 5) {
      bookRecommendation = `当前最长在建项为「${longest.name}」（剩余 ${longest.timerText}，约 ${longest.days} 天），若仓库有即将溢出的${bookKind}可优先给它，否则可配合建筑师药水加速。${weakTip}`.trim();
    } else {
      bookRecommendation = `当前最长在建项「${longest.name}」仅剩 ${longest.timerText}（约 ${longest.days} 天），不建议浪费${bookKind}，自然等完或用建筑师药水更划算。${weakTip}`.trim();
    }
  }

  return {
    hasVillage: true,
    activeCount,
    maxTimerSeconds,
    totalTimerSeconds,
    topUpgrades,
    bookRecommendation
  };
}

export { calcEarthquakeDamage, LIGHTNING_DAMAGE, EARTHQUAKE_PERCENT, BUILDINGS };
