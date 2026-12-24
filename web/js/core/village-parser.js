/**
 * 国际服游戏内「导出村庄数据 JSON」真实 TH19 解析引擎
 * 自动解析：
 * 1. 大本营等级（支持到 TH19）
 * 2. 6 位英雄等级与正在躺王升级的倒计时（timer）
 * 3. 当前全部进行中的工人/实验室升级倒计时
 * 4. 全部 900000xx 英雄装备等级：区分「已成型（>=18级）」vs「未解锁或低于18级不可实战」
 * 5. 缺失的本级新建/合并防御 + 明显低级的短板防御（如新建 Lv.7 防空）
 * 6. 玩家真实的闪电/地震法术等级（自动同步给闪震计算器）
 */

import {
  HERO_CATALOG,
  BUILDING_NAME_MAP,
  UNIT_NAME_MAP,
  SPELL_NAME_MAP,
  PET_NAME_MAP,
  TRAP_NAME_MAP,
  GUARDIAN_NAME_MAP,
  HERO_EQUIPMENTS,
  ALL_EQUIPMENT_ID_MAP,
  KEY_DEFENSES
} from '../data/game-data.js?v=20261224-12';

const TOWN_HALL_DATA_ID = 1000001;
const WALL_DATA_ID = 1000010;
const BUILDER_HALL_DATA_ID = 1000034;
const BUILDER_WALL_DATA_ID = 1000033;
const LIGHTNING_SPELL_ID = 26000000;
const EARTHQUAKE_SPELL_ID = 26000010;
const EPIC_USABLE_MIN_LEVEL = 18; // 18~19本实战史诗装备低于18级默认视为“暂未成型”
const MYTHIC_EQUIPMENT_IDS = new Set([90000063]);
// 游戏 JSON 导出中自带的内部占位条目（非真实英雄装备，官方 API 亦不返回）
const IGNORED_INTERNAL_EQUIPMENT_IDS = new Set([90000062]);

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

const TH_MAX_WALL_LEVEL = {
  7: 7,
  8: 8,
  9: 10,
  10: 11,
  11: 12,
  12: 13,
  13: 14,
  14: 15,
  15: 16,
  16: 17,
  17: 18,
  18: 18,
  19: 19
};

const TH_PET_MAX_SUM = {
  14: 40,
  15: 80,
  16: 110,
  17: 130,
  18: 140,
  19: 150
};

const TH_UNIT_MAX_SUM = {
  7: 40,
  8: 65,
  9: 90,
  10: 115,
  11: 140,
  12: 170,
  13: 205,
  14: 235,
  15: 270,
  16: 300,
  17: 330,
  18: 355,
  19: 380
};

const TH_SPELL_MAX_SUM = {
  7: 12,
  8: 20,
  9: 32,
  10: 42,
  11: 50,
  12: 58,
  13: 66,
  14: 74,
  15: 84,
  16: 92,
  17: 100,
  18: 108,
  19: 115
};

// 主世界核心防御建筑 TH19 满级基准（用于按当本估算核心防御满本率，排除城墙 1000010 与装饰/资源/军事建筑）
const CORE_DEFENSE_TH19_MAX = {
  1000008: 21, // 加农炮
  1000009: 21, // 箭塔
  1000011: 18, // 法师塔
  1000012: 17, // 防空火箭
  1000013: 18, // 迫击炮
  1000015: 8,  // 建筑工人小屋（武装后计防御）
  1000019: 17, // 隐形电磁塔
  1000021: 13, // X 连弩
  1000027: 12, // 地狱之塔
  1000028: 7,  // 空气炮
  1000031: 7,  // 天鹰火炮
  1000032: 13, // 炸弹塔
  1000067: 7,  // 投石炮
  1000072: 4,  // 法术塔
  1000077: 5,  // 巨石碑
  1000079: 3,  // 多功能改装塔
  1000084: 4,  // 合并多头箭塔
  1000085: 4,  // 合并弹跳加农炮
  1000086: 3,  // 复仇之塔
  1000089: 3,  // 炎狱喷火器
  1000097: 3,  // 工坊防御站
  1000102: 3,  // 超级法师塔
  1000105: 2,  // 守护神龛
  1000107: 2,  // 尖刺之塔
  1000108: 2   // 爆竹之塔
};

function lookupThTable(table, th, fallbackLow = 0, fallbackHigh = 0) {
  const n = Math.floor(Number(th) || 0);
  if (table[n] !== undefined) return table[n];
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  if (!keys.length) return fallbackLow;
  if (n < keys[0]) return fallbackLow;
  return table[keys[keys.length - 1]] ?? fallbackHigh;
}

function estimateDefenseMaxForTh(buildingId, townHall, observedLvl = 1) {
  const th = Math.max(7, Math.min(19, Math.floor(Number(townHall) || 19)));
  const th19Max = CORE_DEFENSE_TH19_MAX[buildingId];
  if (!th19Max) return Math.max(1, observedLvl);
  const scale = th >= 19 ? 1 : Math.max(0.45, 1 - (19 - th) * 0.065);
  return Math.max(observedLvl, Math.max(1, Math.round(th19Max * scale)));
}

function cloneProgressStats(stats) {
  if (!stats || typeof stats !== 'object') return null;
  return {
    heroes: stats.heroes ? { ...stats.heroes } : null,
    equipment: stats.equipment ? { ...stats.equipment } : null,
    defenses: stats.defenses ? { ...stats.defenses } : null,
    walls: stats.walls ? { ...stats.walls } : null,
    pets: stats.pets ? { ...stats.pets } : null,
    units: stats.units ? { ...stats.units } : null,
    spells: stats.spells ? { ...stats.spells } : null,
    builderBase: stats.builderBase ? { ...stats.builderBase } : null
  };
}

export const SAMPLE_EXPORT_JSON = JSON.stringify(
  {
    tag: '#DEMO_TH19',
    timestamp: 1798016253,
    buildings: [
      { data: 1000001, lvl: 19 },
      { data: 1000014, lvl: 14, timer: 873697 },
      { data: 1000071, lvl: 12, timer: 530967 },
      { data: 1000067, lvl: 6, timer: 554985 },
      { data: 1000106, lvl: 5, timer: 146193 },
      { data: 1000012, lvl: 7, cnt: 1 },
      { data: 1000012, lvl: 16, cnt: 4 },
      { data: 1000072, lvl: 4, cnt: 2 },
      { data: 1000077, lvl: 5, cnt: 1 },
      { data: 1000079, lvl: 3, cnt: 1 },
      { data: 1000084, lvl: 3, cnt: 3 },
      { data: 1000085, lvl: 3, cnt: 3 },
      { data: 1000086, lvl: 2, cnt: 1 },
      { data: 1000089, lvl: 2, cnt: 2 },
      { data: 1000102, lvl: 2, cnt: 2 },
      { data: 1000105, lvl: 1, cnt: 1 },
      { data: 1000107, lvl: 1, cnt: 2 },
      { data: 1000010, lvl: 19, cnt: 120 },
      { data: 1000010, lvl: 18, cnt: 140 },
      { data: 1000010, lvl: 17, cnt: 90 }
    ],
    heroes: [
      { data: 28000000, lvl: 100, timer: 351571 },
      { data: 28000001, lvl: 101 },
      { data: 28000002, lvl: 85 },
      { data: 28000004, lvl: 48 },
      { data: 28000006, lvl: 80 },
      { data: 28000007, lvl: 24 }
    ],
    pets: [
      { data: 73000000, lvl: 10 },
      { data: 73000001, lvl: 10 },
      { data: 73000002, lvl: 10 },
      { data: 73000003, lvl: 15 },
      { data: 73000004, lvl: 10 },
      { data: 73000007, lvl: 10 },
      { data: 73000008, lvl: 10 },
      { data: 73000009, lvl: 10 },
      { data: 73000010, lvl: 10 },
      { data: 73000011, lvl: 10 },
      { data: 73000016, lvl: 10 },
      { data: 73000017, lvl: 8 }
    ],
    units: [
      { data: 4000000, lvl: 12 },
      { data: 4000001, lvl: 13 },
      { data: 4000002, lvl: 13 },
      { data: 4000003, lvl: 9 },
      { data: 4000004, lvl: 13 },
      { data: 4000005, lvl: 12 },
      { data: 4000006, lvl: 13 },
      { data: 4000007, lvl: 10 },
      { data: 4000008, lvl: 13 },
      { data: 4000009, lvl: 12 },
      { data: 4000012, lvl: 11 },
      { data: 4000015, lvl: 7 },
      { data: 4000023, lvl: 11 },
      { data: 4000059, lvl: 9 },
      { data: 4000065, lvl: 6 },
      { data: 4000110, lvl: 4 },
      { data: 4000123, lvl: 5 },
      { data: 4000150, lvl: 4 }
    ],
    spells: [
      { data: 26000000, lvl: 9 },
      { data: 26000001, lvl: 11 },
      { data: 26000002, lvl: 6 },
      { data: 26000003, lvl: 5 },
      { data: 26000005, lvl: 7 },
      { data: 26000009, lvl: 11 },
      { data: 26000010, lvl: 8 },
      { data: 26000011, lvl: 6 },
      { data: 26000016, lvl: 9 },
      { data: 26000035, lvl: 4 },
      { data: 26000070, lvl: 4 },
      { data: 26000098, lvl: 4 }
    ],
    equipment: [
      { data: 90000010, lvl: 23 },
      { data: 90000013, lvl: 27 },
      { data: 90000014, lvl: 27 },
      { data: 90000015, lvl: 1 },
      { data: 90000019, lvl: 1 },
      { data: 90000022, lvl: 17 },
      { data: 90000032, lvl: 27 },
      { data: 90000035, lvl: 17 },
      { data: 90000039, lvl: 1 },
      { data: 90000040, lvl: 27 },
      { data: 90000048, lvl: 27 },
      { data: 90000049, lvl: 27 },
      { data: 90000050, lvl: 17 },
      { data: 90000051, lvl: 1 },
      { data: 90000053, lvl: 27 },
      { data: 90000060, lvl: 27 },
      { data: 90000063, lvl: 26 }
    ],
    buildings2: [
      { data: 1000034, lvl: 10 },
      { data: 1000041, lvl: 10, cnt: 3 },
      { data: 1000042, lvl: 9, cnt: 2 },
      { data: 1000044, lvl: 10, cnt: 2 },
      { data: 1000048, lvl: 9, cnt: 2 },
      { data: 1000052, lvl: 10, cnt: 1 },
      { data: 1000055, lvl: 9, cnt: 1 }
    ],
    heroes2: [
      { data: 28000003, lvl: 35 },
      { data: 28000005, lvl: 30 }
    ],
    units2: [
      { data: 4000031, lvl: 20 },
      { data: 4000035, lvl: 20 },
      { data: 4000041, lvl: 18 },
      { data: 4000045, lvl: 20 }
    ]
  },
  null,
  2
);

export function formatSeconds(sec) {
  const s = Math.max(0, Number(sec || 0));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  if (days > 0) return `${days}天${hours}小时`;
  const mins = Math.floor((s % 3600) / 60);
  return hours > 0 ? `${hours}小时${mins}分` : `${mins}分钟`;
}

export function parseVillageExportJson(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('请粘贴游戏内导出的村庄 JSON 文本');
  }

  let data;
  try {
    data = JSON.parse(rawText.trim());
  } catch (err) {
    throw new Error('JSON 格式无效，请确认完整复制了游戏导出的全部内容');
  }

  if (!data || typeof data !== 'object') {
    throw new Error('未识别到有效的村庄数据结构');
  }

  const buildings = Array.isArray(data.buildings) ? data.buildings : [];
  const heroesRaw = Array.isArray(data.heroes) ? data.heroes : [];
  const unitsRaw = Array.isArray(data.units) ? data.units : [];
  const siegeRaw = Array.isArray(data.siege_machines) ? data.siege_machines : [];
  const spellsRaw = Array.isArray(data.spells) ? data.spells : [];
  const petsRaw = Array.isArray(data.pets) ? data.pets : [];
  const trapsRaw = Array.isArray(data.traps) ? data.traps : [];
  const guardiansRaw = Array.isArray(data.guardians) ? data.guardians : [];
  const buildings2Raw = Array.isArray(data.buildings2) ? data.buildings2 : [];
  const units2Raw = Array.isArray(data.units2) ? data.units2 : [];
  const heroes2Raw = Array.isArray(data.heroes2) ? data.heroes2 : [];
  const equipmentRaw = Array.isArray(data.equipment)
    ? data.equipment
    : Array.isArray(data.hero_equipment)
      ? data.hero_equipment
      : [];

  // 1. 大本营等级
  const thEntry = buildings.find((b) => Number(b.data) === TOWN_HALL_DATA_ID);
  const townHall = thEntry && Number(thEntry.lvl) ? Number(thEntry.lvl) : Number(data.townHallLevel || 19);

  // 2. 6 位英雄状态与躺王识别
  const heroes = heroesRaw
    .filter((h) => HERO_CATALOG[Number(h.data)])
    .map((h) => {
      const meta = HERO_CATALOG[Number(h.data)];
      return {
        id: Number(h.data),
        key: meta.key,
        name: meta.name,
        short: meta.short,
        level: Number(h.lvl || 0),
        upgrading: Number(h.timer || 0) > 0,
        timerText: Number(h.timer || 0) > 0 ? formatSeconds(h.timer) : ''
      };
    });

  const upgradingHeroes = heroes.filter((h) => h.upgrading);

  // 3. 实时升级队列（建筑 + 英雄 + 战宠 + 实验室兵种/法术/攻城 + 陷阱 + 守护者）
  const activeUpgrades = [];
  for (const b of buildings) {
    if (Number(b.timer || 0) > 0) {
      const id = Number(b.data);
      activeUpgrades.push({
        kind: 'building',
        name: BUILDING_NAME_MAP[id] || `建筑 #${id}`,
        fromLevel: Number(b.lvl || 0),
        toLevel: Number(b.lvl || 0) + 1,
        timerSec: Number(b.timer),
        timerText: formatSeconds(b.timer),
        boosted: Boolean(b.helper_timer || b.helper_recurrent)
      });
    }
  }
  for (const h of upgradingHeroes) {
    const rawH = heroesRaw.find((x) => Number(x.data) === h.id);
    activeUpgrades.push({
      kind: 'hero',
      name: h.name,
      fromLevel: h.level,
      toLevel: h.level + 1,
      timerSec: Number(rawH?.timer || 0),
      timerText: h.timerText,
      boosted: Boolean(rawH?.helper_timer || rawH?.helper_recurrent)
    });
  }
  for (const pet of petsRaw) {
    if (Number(pet.timer || 0) > 0) {
      const id = Number(pet.data);
      activeUpgrades.push({
        kind: 'pet',
        name: `战宠 · ${PET_NAME_MAP[id] || `战宠 #${id}`}`,
        fromLevel: Number(pet.lvl || 0),
        toLevel: Number(pet.lvl || 0) + 1,
        timerSec: Number(pet.timer),
        timerText: formatSeconds(pet.timer),
        boosted: Boolean(pet.helper_timer || pet.helper_recurrent)
      });
    }
  }
  for (const u of unitsRaw) {
    if (Number(u.timer || 0) > 0) {
      const id = Number(u.data);
      activeUpgrades.push({
        kind: 'lab',
        name: `实验室 · ${UNIT_NAME_MAP[id] || `兵种 #${id}`}`,
        fromLevel: Number(u.lvl || 0),
        toLevel: Number(u.lvl || 0) + 1,
        timerSec: Number(u.timer),
        timerText: formatSeconds(u.timer),
        boosted: Boolean(u.helper_timer || u.helper_recurrent)
      });
    }
  }
  for (const s of spellsRaw) {
    if (Number(s.timer || 0) > 0) {
      const id = Number(s.data);
      activeUpgrades.push({
        kind: 'lab',
        name: `实验室 · ${SPELL_NAME_MAP[id] || `法术 #${id}`}`,
        fromLevel: Number(s.lvl || 0),
        toLevel: Number(s.lvl || 0) + 1,
        timerSec: Number(s.timer),
        timerText: formatSeconds(s.timer),
        boosted: Boolean(s.helper_timer || s.helper_recurrent)
      });
    }
  }
  for (const sm of siegeRaw) {
    if (Number(sm.timer || 0) > 0) {
      const id = Number(sm.data);
      activeUpgrades.push({
        kind: 'lab',
        name: `实验室 · ${UNIT_NAME_MAP[id] || `攻城机器 #${id}`}`,
        fromLevel: Number(sm.lvl || 0),
        toLevel: Number(sm.lvl || 0) + 1,
        timerSec: Number(sm.timer),
        timerText: formatSeconds(sm.timer),
        boosted: Boolean(sm.helper_timer || sm.helper_recurrent)
      });
    }
  }
  for (const tr of trapsRaw) {
    if (Number(tr.timer || 0) > 0) {
      const id = Number(tr.data);
      activeUpgrades.push({
        kind: 'trap',
        name: `陷阱 · ${TRAP_NAME_MAP[id] || `陷阱 #${id}`}`,
        fromLevel: Number(tr.lvl || 0),
        toLevel: Number(tr.lvl || 0) + 1,
        timerSec: Number(tr.timer),
        timerText: formatSeconds(tr.timer),
        boosted: Boolean(tr.helper_timer || tr.helper_recurrent)
      });
    }
  }
  for (const g of guardiansRaw) {
    if (Number(g.timer || 0) > 0) {
      const id = Number(g.data);
      activeUpgrades.push({
        kind: 'guardian',
        name: `守护者 · ${GUARDIAN_NAME_MAP[id] || `守护者 #${id}`}`,
        fromLevel: Number(g.lvl || 0),
        toLevel: Number(g.lvl || 0) + 1,
        timerSec: Number(g.timer),
        timerText: formatSeconds(g.timer),
        boosted: Boolean(g.helper_timer || g.helper_recurrent)
      });
    }
  }
  activeUpgrades.sort((a, b) => a.timerSec - b.timerSec);

  // 4. 英雄装备精准等级分析（900000xx）
  const equipLevelById = new Map();
  for (const item of equipmentRaw) {
    equipLevelById.set(Number(item.data), Number(item.lvl || 0));
  }

  const epicCatalog = HERO_EQUIPMENTS.filter((e) => e.rarity === 'epic' && e.gameId);
  const readyEpics = [];
  const lowLevelEpics = [];
  const missingEquipments = [];

  for (const eq of epicCatalog) {
    const lv = equipLevelById.get(eq.gameId) || 0;
    if (lv >= EPIC_USABLE_MIN_LEVEL) {
      readyEpics.push({ ...eq, level: lv });
    } else {
      // 未解锁或低于 18 级（例如 1 级魔镜、17 级火球）纳入「未成型/不可实战」清单供配兵排雷
      missingEquipments.push(eq.key);
      lowLevelEpics.push({ ...eq, level: lv });
    }
  }

  // 检测神话/传奇装备（如 90000063 暴风雪战斧）及超出已知目录的新版本装备 ID（忽略内部占位符如 90000062）
  const unknownNewEquipments = [];
  for (const [id, lv] of equipLevelById.entries()) {
    if (IGNORED_INTERNAL_EQUIPMENT_IDS.has(id)) continue;
    const meta = ALL_EQUIPMENT_ID_MAP[id];
    if (!meta) {
      if (lv > 1) {
        unknownNewEquipments.push({ id, level: lv, label: `新版本装备 #${id}` });
      }
    } else if (lv > 0 && (MYTHIC_EQUIPMENT_IDS.has(id) || meta.rarity === 'legendary' || meta.rarity === 'mythic')) {
      unknownNewEquipments.push({ id, level: lv, label: `${meta.hero} · ${meta.name}（神话）` });
    }
  }

  // 5. 缺失的新建/合并防御 + 明显落后的短板防御
  const builtDefenseIds = new Set(
    buildings
      .filter((b) => Number(b.lvl || 0) > 0 || Number(b.cnt || 0) > 0)
      .map((b) => Number(b.data))
  );

  const missingDefenses = [];
  for (const def of KEY_DEFENSES) {
    if (townHall >= def.minTh && !builtDefenseIds.has(def.gameId)) {
      missingDefenses.push(def.key);
    }
  }

  // 检查同类防御里等级差距 >= 4 级的“刚新建短板防御”（例如 4座16级防空 + 1座7级防空）
  const groupedLevels = new Map();
  for (const b of buildings) {
    const id = Number(b.data);
    if (![1000012, 1000021, 1000027, 1000067, 1000019, 1000084, 1000085, 1000089, 1000107].includes(id)) {
      continue;
    }
    const list = groupedLevels.get(id) || [];
    list.push({ lvl: Number(b.lvl || 0), cnt: Number(b.cnt || 1) });
    groupedLevels.set(id, list);
  }

  const underleveledDefenses = [];
  for (const [id, entries] of groupedLevels.entries()) {
    const maxLv = Math.max(...entries.map((e) => e.lvl));
    const minLv = Math.min(...entries.map((e) => e.lvl));
    if (maxLv - minLv >= 2) {
      const lowCnt = entries.filter((e) => e.lvl === minLv).reduce((acc, cur) => acc + cur.cnt, 0);
      underleveledDefenses.push({
        id,
        name: BUILDING_NAME_MAP[id] || `防御 #${id}`,
        minLevel: minLv,
        maxLevel: maxLv,
        count: lowCnt
      });
    }
  }

  // 6. 读取玩家真实闪电与地震法术等级（同步到闪震计算器）
  const zapSpell = spellsRaw.find((s) => Number(s.data) === LIGHTNING_SPELL_ID);
  const eqSpell = spellsRaw.find((s) => Number(s.data) === EARTHQUAKE_SPELL_ID);

  // 判定发育阶段：若有核心进攻建筑(城堡/英雄大厅/军团兵营)正在升级或有缺失新防御，视为刚升本阶段
  const upgradingCoreOffense = activeUpgrades.some((u) =>
    ['部落城堡', '英雄大厅', '实验室', '军团兵营'].includes(u.name)
  );
  const suggestedStage = missingDefenses.length > 0 || upgradingCoreOffense ? 'fresh_th' : 'mid_th';

  // 7. 计算 8 维满本原始统计（供个人成长与荣誉殿堂引擎复用）
  const heroLevelSum = heroes.reduce((acc, h) => acc + Math.max(0, Number(h.level) || 0), 0);
  const heroMaxSum = lookupThTable(TH_HERO_MAX_SUM, townHall, 10, 510);

  let mythicCount = 0;
  for (const [id, lv] of equipLevelById.entries()) {
    if (lv <= 0) continue;
    const meta = ALL_EQUIPMENT_ID_MAP[id];
    if (MYTHIC_EQUIPMENT_IDS.has(id) || meta?.rarity === 'legendary' || meta?.rarity === 'mythic') {
      mythicCount += 1;
    }
  }
  const ownedCatalogLevels = epicCatalog
    .map((eq) => equipLevelById.get(eq.gameId) || 0)
    .filter((lv) => lv > 0);
  const avgEpicLevel = ownedCatalogLevels.length > 0
    ? Math.round((ownedCatalogLevels.reduce((s, lv) => s + lv, 0) / ownedCatalogLevels.length) * 10) / 10
    : 0;

  let defenseTotalLevel = 0;
  let defenseMaxEstimate = 0;
  let defenseBuildingCount = 0;
  for (const b of buildings) {
    const id = Number(b.data);
    if (id === WALL_DATA_ID) continue;
    if (!CORE_DEFENSE_TH19_MAX[id]) continue;
    const lvl = Math.max(0, Number(b.lvl || 0));
    if (lvl <= 0) continue;
    // 建筑工人小屋 Lv.1 不具防御炮台，>=2 级起计入武装防御
    if (id === 1000015 && lvl < 2) continue;
    const cnt = b.cnt === undefined ? 1 : Math.max(0, Number(b.cnt) || 0);
    if (cnt <= 0) continue;
    defenseBuildingCount += cnt;
    defenseTotalLevel += lvl * cnt;
    defenseMaxEstimate += estimateDefenseMaxForTh(id, townHall, lvl) * cnt;
  }
  if (defenseBuildingCount > 0 && missingDefenses.length > 0) {
    for (const defKey of missingDefenses) {
      const defMeta = KEY_DEFENSES.find((d) => d.key === defKey);
      if (defMeta) {
        defenseMaxEstimate += estimateDefenseMaxForTh(defMeta.gameId, townHall, 1);
      }
    }
  }

  const wallEntries = buildings.filter((b) => Number(b.data) === WALL_DATA_ID);
  let wallTotalCount = 0;
  let highestObservedWall = 0;
  let wallLevelSum = 0;
  for (const w of wallEntries) {
    const lvl = Math.max(0, Number(w.lvl || 0));
    const cnt = w.cnt === undefined ? 1 : Math.max(0, Number(w.cnt) || 0);
    if (cnt <= 0) continue;
    wallTotalCount += cnt;
    wallLevelSum += lvl * cnt;
    if (lvl > highestObservedWall) highestObservedWall = lvl;
  }
  const tableWallMax = lookupThTable(TH_MAX_WALL_LEVEL, townHall, 7, 19);
  const maxWallLevel = Math.max(tableWallMax, highestObservedWall);
  const highWallThreshold = Math.max(1, maxWallLevel - 1);
  let wallMaxCount = 0;
  let wallHighLevelCount = 0;
  for (const w of wallEntries) {
    const lvl = Math.max(0, Number(w.lvl || 0));
    const cnt = w.cnt === undefined ? 1 : Math.max(0, Number(w.cnt) || 0);
    if (cnt <= 0) continue;
    if (lvl >= maxWallLevel) wallMaxCount += cnt;
    if (lvl >= highWallThreshold) wallHighLevelCount += cnt;
  }

  let petLevelSum = 0;
  let petUnlockedCount = 0;
  for (const p of petsRaw) {
    const lvl = Math.max(0, Number(p.lvl || 0));
    if (lvl > 0) {
      petLevelSum += lvl;
      petUnlockedCount += 1;
    }
  }
  const petMaxSum = townHall >= 14 ? lookupThTable(TH_PET_MAX_SUM, townHall, 0, 150) : 0;

  let unitLevelSum = 0;
  let unitUnlockedCount = 0;
  for (const u of unitsRaw) {
    const lvl = Math.max(0, Number(u.lvl || 0));
    if (lvl > 0) {
      unitLevelSum += lvl;
      unitUnlockedCount += 1;
    }
  }
  const unitMaxSum = lookupThTable(TH_UNIT_MAX_SUM, townHall, 40, 380);

  let spellLevelSum = 0;
  let spellUnlockedCount = 0;
  for (const s of spellsRaw) {
    const lvl = Math.max(0, Number(s.lvl || 0));
    if (lvl > 0) {
      spellLevelSum += lvl;
      spellUnlockedCount += 1;
    }
  }
  const spellMaxSum = lookupThTable(TH_SPELL_MAX_SUM, townHall, 12, 115);

  const bhEntry = buildings2Raw.find((b) => Number(b.data) === BUILDER_HALL_DATA_ID);
  const bhLevel = bhEntry ? Math.max(0, Number(bhEntry.lvl || 0)) : 0;
  const bbHeroSum = heroes2Raw.reduce((acc, h) => acc + Math.max(0, Number(h.lvl || 0)), 0);
  let bbBuildingSum = 0;
  let bbBuildingCount = 0;
  for (const b2 of buildings2Raw) {
    const id = Number(b2.data);
    if (id === BUILDER_WALL_DATA_ID || id === BUILDER_HALL_DATA_ID) continue;
    const lvl = Math.max(0, Number(b2.lvl || 0));
    if (lvl <= 0) continue;
    const cnt = b2.cnt === undefined ? 1 : Math.max(0, Number(b2.cnt) || 0);
    if (cnt <= 0) continue;
    bbBuildingSum += lvl * cnt;
    bbBuildingCount += cnt;
  }
  let bbUnitSum = 0;
  let bbUnitCount = 0;
  for (const u2 of units2Raw) {
    const lvl = Math.max(0, Number(u2.lvl || 0));
    if (lvl > 0) {
      bbUnitSum += lvl;
      bbUnitCount += 1;
    }
  }
  const bbMaxBuildingLv = Math.max(1, bhLevel || 10);
  const bbRawBldgPct = bbBuildingCount > 0
    ? Math.min(100, Math.round((bbBuildingSum / (bbBuildingCount * bbMaxBuildingLv)) * 100))
    : 0;
  const bbMaxUnitLv = Math.max(2, bhLevel * 2 || 20);
  const bbRawUnitPct = bbUnitCount > 0
    ? Math.min(100, Math.round((bbUnitSum / (bbUnitCount * bbMaxUnitLv)) * 100))
    : 0;
  const buildingAvgPct = bbBuildingCount > 0 && bbUnitCount > 0
    ? Math.round(bbRawBldgPct * 0.7 + bbRawUnitPct * 0.3)
    : (bbBuildingCount > 0 ? bbRawBldgPct : bbRawUnitPct);

  const progressStats = {
    heroes: {
      levelSum: heroLevelSum,
      maxSum: heroMaxSum,
      count: heroes.length
    },
    equipment: {
      readyEpics: readyEpics.length,
      totalEpics: epicCatalog.length,
      mythicCount,
      avgEpicLevel
    },
    defenses: {
      totalLevel: defenseTotalLevel,
      maxEstimate: defenseMaxEstimate,
      buildingCount: defenseBuildingCount
    },
    walls: {
      totalCount: wallTotalCount,
      maxCount: wallMaxCount,
      highLevelCount: wallHighLevelCount,
      maxWallLevel,
      levelSum: wallLevelSum
    },
    pets: {
      levelSum: petLevelSum,
      maxSum: petMaxSum,
      unlockedCount: petUnlockedCount
    },
    units: {
      levelSum: unitLevelSum,
      maxSum: unitMaxSum,
      unlockedCount: unitUnlockedCount
    },
    spells: {
      levelSum: spellLevelSum,
      maxSum: spellMaxSum,
      unlockedCount: spellUnlockedCount
    },
    builderBase: {
      bhLevel,
      heroSum: bbHeroSum,
      buildingAvgPct
    }
  };

  return {
    tag: data.tag || '未标注标签',
    townHall,
    heroes,
    upgradingHeroes,
    activeUpgrades,
    readyEpics,
    lowLevelEpics,
    unknownNewEquipments,
    missingEquipments,
    missingDefenses,
    underleveledDefenses,
    spellLevels: {
      lightning: zapSpell ? Number(zapSpell.lvl) : null,
      earthquake: eqSpell ? Number(eqSpell.lvl) : null
    },
    suggestedStage,
    progressStats
  };
}

const OFFICIAL_HERO_NAME_MAP = {
  'barbarian king': 28000000,
  'archer queen': 28000001,
  'grand warden': 28000002,
  'royal champion': 28000004,
  'minion prince': 28000006,
  'dragon duke': 28000007
};

const OFFICIAL_EPIC_NAME_TO_KEY = {
  'electro boots': 'electro_boots',
  'rocket spear': 'rocket_spear',
  'frost flake': 'frost_flake',
  fireball: 'fireball',
  'heroic torch': 'heroic_torch',
  'spiky ball': 'spiky_ball',
  'giant gauntlet': 'giant_gauntlet',
  'snake bracelet': 'snake_bracelet',
  'stick horse': 'stick_horse',
  'magic mirror': 'magic_mirror',
  'action figure': 'action_figure',
  'frozen arrow': 'frozen_arrow',
  'dark crown': 'dark_crown',
  'meteor staff': 'meteor_staff',
  'rocket backpack': 'rocket_backpack',
  'revenge deck': 'revenge_deck'
};

const OFFICIAL_EXTRA_SPECIAL_EQUIP_MAP = {
  'blizzard axe': '蛮王 · 暴雪战斧（神话）',
  'monolith arrow': '女王 · 巨石箭',
  'portal pendant': '亡灵王 · 传送吊坠',
  'lavaloon puppet': '咏王 · 熔岩气球人偶'
};

function normalizePlayerTagSimple(raw) {
  if (raw === null || raw === undefined) return '';
  const cleaned = String(raw).trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
  return cleaned ? `#${cleaned}` : '';
}

function extractOfficialSpellLevels(spellsInput, existingSpellLevels = null) {
  let lightning = null;
  let earthquake = null;

  if (Array.isArray(spellsInput)) {
    for (const s of spellsInput) {
      if (!s || typeof s !== 'object') continue;
      const name = String(s.name || '').trim().toLowerCase();
      const lv = Number(s.level ?? s.lvl ?? 0) || 0;
      if (lv <= 0) continue;
      if (name === 'lightning spell' || name === 'lightning') {
        lightning = lv;
      } else if (name === 'earthquake spell' || name === 'earthquake') {
        earthquake = lv;
      }
    }
  } else if (spellsInput && typeof spellsInput === 'object') {
    const rawL = Number(spellsInput.lightning ?? 0);
    const rawE = Number(spellsInput.earthquake ?? 0);
    if (Number.isFinite(rawL) && rawL > 0) lightning = rawL;
    if (Number.isFinite(rawE) && rawE > 0) earthquake = rawE;
  }

  const fallbackL = Number(existingSpellLevels?.lightning ?? 0);
  const fallbackE = Number(existingSpellLevels?.earthquake ?? 0);

  return {
    lightning: lightning ?? (Number.isFinite(fallbackL) && fallbackL > 0 ? fallbackL : null),
    earthquake: earthquake ?? (Number.isFinite(fallbackE) && fallbackE > 0 ? fallbackE : null)
  };
}

/**
 * 将官方 API 玩家档案（alliance-players.json 单人对象）免导 JSON 转换为村庄画像。
 * - 自动映射英文英雄名与全部 16 件史诗装备到全站 HERO_EQUIPMENTS 键名（与 18 级成型门槛同口径）
 * - 同步收录暴雪战斧（神话）、巨石箭、传送吊坠及后续 maxLevel>=27 新装备
 * - 同一账号时保留 existingProfile 中原有 JSON 导入的建筑队列与防御短板；切换不同账号时自动隔离不串号
 */
export function parseOfficialPlayerToVillage(apiPlayer, existingProfile = null) {
  if (!apiPlayer || typeof apiPlayer !== 'object' || Array.isArray(apiPlayer)) {
    throw new Error('未识别到有效的官方玩家档案数据');
  }

  const prev = existingProfile && typeof existingProfile === 'object' ? existingProfile : null;
  const prevTag = normalizePlayerTagSimple(prev?.tag || '');
  const apiTag = normalizePlayerTagSimple(apiPlayer.tag || '');
  const tag = apiTag || prevTag || prev?.tag || '未标注标签';
  const sameTag = Boolean(prev && prevTag && apiTag && prevTag === apiTag);
  const isAccountSwitch = Boolean(prev && !sameTag);
  const name = String(apiPlayer.name || (sameTag ? prev?.name : '') || '').trim();
  const townHall = Number(apiPlayer.th ?? apiPlayer.townHallLevel ?? (sameTag ? prev?.townHall : 19) ?? 19) || 19;

  // 1. 映射主世界 6 位英雄（自动忽略夜世界战争机器/战斗直升机）；同账号保留 JSON 中的躺王倒计时标记
  const prevHeroById = new Map(
    sameTag && Array.isArray(prev?.heroes)
      ? prev.heroes.filter((h) => h && h.id).map((h) => [Number(h.id), h])
      : []
  );
  const rawHeroes = Array.isArray(apiPlayer.heroes) ? apiPlayer.heroes : [];
  const heroMap = new Map();
  for (const h of rawHeroes) {
    if (!h || typeof h !== 'object') continue;
    if (h.village && String(h.village).toLowerCase() !== 'home') continue;
    const heroNameKey = String(h.name || '').trim().toLowerCase();
    const heroId = OFFICIAL_HERO_NAME_MAP[heroNameKey];
    if (!heroId || !HERO_CATALOG[heroId]) continue;
    const meta = HERO_CATALOG[heroId];
    const prevHero = prevHeroById.get(heroId);
    heroMap.set(heroId, {
      id: heroId,
      key: meta.key,
      name: meta.name,
      short: meta.short,
      level: Math.max(0, Number(h.level ?? h.lvl ?? 0) || 0),
      maxLevel: Math.max(0, Number(h.maxLevel ?? 0) || 0),
      upgrading: Boolean(prevHero?.upgrading),
      timerText: prevHero?.upgrading ? String(prevHero.timerText || '') : ''
    });
  }
  const heroes = Array.from(heroMap.values()).sort((a, b) => a.id - b.id);
  const upgradingHeroes = heroes.filter((h) => h.upgrading);

  // 2. 映射英文史诗装备名 -> HERO_EQUIPMENTS 键名，并收录神话/新史诗装备
  const rawEquipment = Array.isArray(apiPlayer.equipment)
    ? apiPlayer.equipment
    : Array.isArray(apiPlayer.heroEquipment)
      ? apiPlayer.heroEquipment
      : [];

  const epicCatalog = HERO_EQUIPMENTS.filter((e) => e.rarity === 'epic' && e.gameId);
  const validEpicKeys = new Set(epicCatalog.map((e) => e.key));
  const epicIdToKey = new Map(epicCatalog.map((e) => [e.gameId, e.key]));
  const epicLevelByKey = new Map();
  const extraSpecialMap = new Map();

  for (const item of rawEquipment) {
    if (!item || typeof item !== 'object') continue;
    const rawName = String(item.name || '').trim();
    const normName = rawName.toLowerCase();
    const rawKey = String(item.key || '').trim();
    const rawId = Number(item.data ?? item.gameId ?? 0);
    const lv = Math.max(0, Number(item.level ?? item.lvl ?? 0) || 0);
    const maxLv = Math.max(0, Number(item.maxLevel ?? 0) || 0);
    const mappedKey =
      OFFICIAL_EPIC_NAME_TO_KEY[normName] ||
      (validEpicKeys.has(rawKey) ? rawKey : '') ||
      (validEpicKeys.has(normName) ? normName : '') ||
      (epicIdToKey.get(rawId) || '');
    if (mappedKey) {
      const prevLv = epicLevelByKey.get(mappedKey) || 0;
      if (lv > prevLv) {
        epicLevelByKey.set(mappedKey, lv);
      }
      continue;
    }
    const extraLabel =
      OFFICIAL_EXTRA_SPECIAL_EQUIP_MAP[normName] ||
      (maxLv >= 27 && rawName ? `${rawName}${maxLv >= 33 ? '（神话）' : '（新史诗）'}` : '');
    if (extraLabel && lv > 0) {
      const prevExtra = extraSpecialMap.get(extraLabel);
      if (!prevExtra || lv > prevExtra.level) {
        extraSpecialMap.set(extraLabel, { id: rawId || 0, label: extraLabel, level: lv });
      }
    }
  }

  const readyEpics = [];
  const lowLevelEpics = [];
  const missingItems = [];

  for (const eq of epicCatalog) {
    const lv = epicLevelByKey.get(eq.key) || 0;
    if (lv >= EPIC_USABLE_MIN_LEVEL) {
      readyEpics.push({ ...eq, level: lv });
    } else {
      missingItems.push(eq.key);
      lowLevelEpics.push({ ...eq, level: lv });
    }
  }

  // 3. 同一账号保留已有 JSON 导入的建筑队列、防御短板与 8 维进度原始统计；切换不同账号时清空避免串号
  const missingDefenses =
    sameTag && Array.isArray(prev?.missingDefenses) ? [...prev.missingDefenses] : [];
  const activeUpgrades =
    sameTag && Array.isArray(prev?.activeUpgrades)
      ? prev.activeUpgrades.map((u) => (u && typeof u === 'object' ? { ...u } : u))
      : [];
  const underleveledDefenses =
    sameTag && Array.isArray(prev?.underleveledDefenses)
      ? prev.underleveledDefenses.map((d) => (d && typeof d === 'object' ? { ...d } : d))
      : [];
  const progressStats = sameTag ? cloneProgressStats(prev?.progressStats) : null;
  const unknownNewEquipments =
    extraSpecialMap.size > 0
      ? Array.from(extraSpecialMap.values())
      : sameTag && Array.isArray(prev?.unknownNewEquipments)
        ? prev.unknownNewEquipments.map((e) => (e && typeof e === 'object' ? { ...e } : e))
        : [];

  // 4. 闪电/地震法术等级
  const spellLevels = extractOfficialSpellLevels(
    apiPlayer.spells,
    sameTag ? prev?.spellLevels || null : null
  );

  const upgradingCoreOffense = activeUpgrades.some((u) =>
    ['部落城堡', '英雄大厅', '实验室', '军团兵营'].includes(u?.name)
  );
  const suggestedStage =
    (sameTag ? prev?.suggestedStage || prev?.stage : '') ||
    (missingDefenses.length > 0 || upgradingCoreOffense ? 'fresh_th' : 'mid_th');

  return {
    tag,
    name,
    clanTag: normalizePlayerTagSimple(apiPlayer.clanTag || apiPlayer.clan?.tag || ''),
    clanName: String(apiPlayer.clanName || apiPlayer.clan?.name || '').trim(),
    townHall,
    expLevel: Math.max(0, Number(apiPlayer.expLevel) || 0),
    trophies: Math.max(0, Number(apiPlayer.trophies) || 0),
    bestTrophies: Math.max(0, Number(apiPlayer.bestTrophies) || 0),
    warStars: Math.max(0, Number(apiPlayer.warStars) || 0),
    heroes,
    upgradingHeroes,
    activeUpgrades,
    readyEpics,
    lowLevelEpics,
    unknownNewEquipments,
    missingItems,
    missingEquipments: [...missingItems],
    missingDefenses,
    underleveledDefenses,
    spellLevels,
    suggestedStage,
    progressStats,
    isAccountSwitch,
    source: 'official_api',
    syncedAt: String(apiPlayer.syncedAt || new Date().toISOString())
  };
}
