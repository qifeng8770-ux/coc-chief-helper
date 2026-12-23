/**
 * 闪电 / 地震法术计算器核心引擎（真实 TH19 数值版）
 * - 闪电法术 Lv1–Lv14（最高 760 伤害）
 * - 地震法术 Lv1–Lv8（建筑伤害 5~8 级封顶 29%，6~8 级递增地面英雄伤害）
 * - 覆盖 TH15–TH19 全部核心高血防御真实血量（对齐 assets.clashk.ing/static_data.json）
 */

export const LIGHTNING_DAMAGE = {
  1: 150, 2: 180, 3: 210, 4: 240, 5: 270, 6: 320, 7: 400,
  8: 480, 9: 560, 10: 600, 11: 640, 12: 680, 13: 720, 14: 760
};

export const EARTHQUAKE_PERCENT = {
  1: 0.145, 2: 0.17, 3: 0.21, 4: 0.25,
  5: 0.29, 6: 0.29, 7: 0.29, 8: 0.29
};

export const BUILDINGS = [
  {
    id: 'air_defense',
    name: '防空火箭',
    shortName: '防空火箭',
    tip: '飞龙 / 雷龙前戏最常闪震目标，注意顺手捎带旁边空气炮或法师塔',
    levels: [
      { level: 10, hp: 1400 }, { level: 11, hp: 1500 }, { level: 12, hp: 1650 },
      { level: 13, hp: 1750 }, { level: 14, hp: 1850 }, { level: 15, hp: 1950 },
      { level: 16, hp: 2050 }, { level: 17, hp: 2150 }
    ]
  },
  {
    id: 'inferno',
    name: '地狱之塔',
    shortName: '地狱之塔',
    tip: '1 瓶地震覆盖范围极广，可同时削弱相邻的多座核心防御',
    levels: [
      { level: 6, hp: 3000 }, { level: 7, hp: 3300 }, { level: 8, hp: 3700 },
      { level: 9, hp: 4000 }, { level: 10, hp: 4400 }, { level: 11, hp: 4800 },
      { level: 12, hp: 5100 }
    ]
  },
  {
    id: 'scattershot',
    name: '投石炮',
    shortName: '投石炮',
    tip: '高本对集群部队威胁极大，1 地震配合闪电可顺带削弱周边防御',
    levels: [
      { level: 1, hp: 3600 }, { level: 2, hp: 4200 }, { level: 3, hp: 4800 },
      { level: 4, hp: 5100 }, { level: 5, hp: 5410 }, { level: 6, hp: 5600 },
      { level: 7, hp: 5800 }
    ]
  },
  {
    id: 'firespitter',
    name: '炎狱喷火器',
    shortName: '喷火器',
    tip: 'TH17+ 扇形持续高伤核心，注意其朝向并优先从盲区切入或闪震处理',
    levels: [
      { level: 1, hp: 4500 }, { level: 2, hp: 5000 }, { level: 3, hp: 5300 }
    ]
  },
  {
    id: 'super_wizard_tower',
    name: '超级法师塔',
    shortName: '超法塔',
    tip: 'TH18+ 强力连锁群伤防御，血量极厚，强烈建议配 1 瓶地震省 2 格法术',
    levels: [
      { level: 1, hp: 6000 }, { level: 2, hp: 6300 }
    ]
  },
  {
    id: 'revenge_tower',
    name: '复仇之塔',
    shortName: '复仇塔',
    tip: 'TH18+ 越到残局伤害越恐怖，建议中前戏用英雄前戏或法术尽早拆掉',
    levels: [
      { level: 1, hp: 5800 }, { level: 2, hp: 6200 }
    ]
  },
  {
    id: 'spiky_tower',
    name: '尖刺之塔',
    shortName: '尖刺塔',
    tip: 'TH19 最新核心高血防御（满级 6363 HP），1 地震可立省 2 格法术空间',
    levels: [
      { level: 1, hp: 5959 }, { level: 2, hp: 6363 }
    ]
  },
  {
    id: 'firecracker_tower',
    name: '爆竹之塔',
    shortName: '爆竹塔',
    tip: 'TH19 高血新防御，血量厚，1 瓶地震可大幅减少所需闪电数量',
    levels: [
      { level: 1, hp: 6500 }, { level: 2, hp: 6700 }
    ]
  },
  {
    id: 'monolith',
    name: '巨石碑',
    shortName: '巨石碑',
    tip: '百分比单点杀手，1 地震配合高阶闪电收益极高',
    levels: [
      { level: 1, hp: 4747 }, { level: 2, hp: 5050 }, { level: 3, hp: 5353 },
      { level: 4, hp: 5656 }, { level: 5, hp: 5959 }
    ]
  },
  {
    id: 'xbow',
    name: 'X 连弩',
    shortName: 'X 连弩',
    tip: '常与地狱塔并排，可用 1 地震一石二鸟',
    levels: [
      { level: 8, hp: 4000 }, { level: 9, hp: 4200 }, { level: 10, hp: 4400 },
      { level: 11, hp: 4600 }, { level: 12, hp: 4800 }, { level: 13, hp: 5000 },
      { level: 14, hp: 5450 }
    ]
  },
  {
    id: 'air_sweeper',
    name: '空气炮',
    shortName: '空气炮',
    tip: '2 瓶高阶闪电即可带走，空军流开局必看吹风方向',
    levels: [
      { level: 4, hp: 900 }, { level: 5, hp: 950 }, { level: 6, hp: 1000 }, { level: 7, hp: 1050 }
    ]
  }
];

export function applyDynamicGameStats(stats) {
  if (!stats || typeof stats !== 'object') return;
  if (stats.lightningDamage && typeof stats.lightningDamage === 'object') {
    for (const [lv, dmg] of Object.entries(stats.lightningDamage)) {
      if (Number(dmg) > 0) LIGHTNING_DAMAGE[Number(lv)] = Number(dmg);
    }
  }
  if (stats.defenseLevels && typeof stats.defenseLevels === 'object') {
    for (const building of BUILDINGS) {
      const nextLevels = stats.defenseLevels[building.id];
      if (Array.isArray(nextLevels) && nextLevels.length > 0) {
        building.levels = nextLevels.map((l) => ({ level: Number(l.level), hp: Number(l.hp) }));
      }
    }
  }
}

export function getEarthquakeTotalPercent(eqLevel, eqCount) {
  const base = EARTHQUAKE_PERCENT[eqLevel];
  if (!base || eqCount <= 0) return 0;
  let total = 0;
  for (let i = 1; i <= eqCount; i += 1) {
    total += base / (2 * i - 1);
  }
  return Math.min(1, total);
}

export function calcEarthquakeDamage(maxHp, eqLevel, eqCount) {
  if (eqCount <= 0 || maxHp <= 0) return 0;
  return Math.floor(maxHp * getEarthquakeTotalPercent(eqLevel, eqCount) + 1e-9);
}

export function calculatePlan({ buildingId, buildingLevel, lightningLevel, earthquakeLevel }) {
  const building = BUILDINGS.find((b) => b.id === buildingId) || BUILDINGS[0];
  const levelEntry =
    building.levels.find((item) => item.level === Number(buildingLevel)) ||
    building.levels[building.levels.length - 1];

  const zapLv = LIGHTNING_DAMAGE[Number(lightningLevel)] ? Number(lightningLevel) : 14;
  const zapDmg = LIGHTNING_DAMAGE[zapLv];
  const eqLv = EARTHQUAKE_PERCENT[Number(earthquakeLevel)] ? Number(earthquakeLevel) : 8;
  const maxHp = levelEntry.hp;

  const candidates = [];
  for (let eqCount = 0; eqCount <= 2; eqCount += 1) {
    const eqDmg = calcEarthquakeDamage(maxHp, eqLv, eqCount);
    const remainingHp = Math.max(0, maxHp - eqDmg);
    const zapCount = remainingHp === 0 ? 0 : Math.ceil(remainingHp / zapDmg);
    const totalZapDmg = zapCount * zapDmg;
    const totalDamage = eqDmg + totalZapDmg;
    const totalSpace = eqCount + zapCount;

    candidates.push({
      key: `eq${eqCount}_zap${zapCount}`,
      label: eqCount === 0 ? '纯闪电方案' : `${eqCount} 地震 + ${zapCount} 闪电`,
      eqCount,
      zapCount,
      totalSpace,
      eqDamage: eqDmg,
      zapDamage: totalZapDmg,
      totalDamage,
      overkill: Math.max(0, totalDamage - maxHp),
      eqRatioPct: Math.round((eqDmg / maxHp) * 100)
    });
  }

  const plans = [...candidates].sort((a, b) =>
    a.totalSpace !== b.totalSpace ? a.totalSpace - b.totalSpace : a.eqCount - b.eqCount
  );

  return {
    building,
    buildingLevel: levelEntry.level,
    maxHp,
    lightningLevel: zapLv,
    lightningDamage: zapDmg,
    earthquakeLevel: eqLv,
    earthquakeBasePct: Math.round(EARTHQUAKE_PERCENT[eqLv] * 1000) / 10,
    best: plans[0],
    savedSpace: Math.max(0, candidates[0].totalSpace - plans[0].totalSpace),
    plans
  };
}
