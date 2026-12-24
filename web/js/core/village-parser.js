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
  HERO_EQUIPMENTS,
  ALL_EQUIPMENT_ID_MAP,
  KEY_DEFENSES
} from '../data/game-data.js?v=20261224-10';

const TOWN_HALL_DATA_ID = 1000001;
const LIGHTNING_SPELL_ID = 26000000;
const EARTHQUAKE_SPELL_ID = 26000010;
const EPIC_USABLE_MIN_LEVEL = 18; // 18~19本实战史诗装备低于18级默认视为“暂未成型”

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
      { data: 1000107, lvl: 1, cnt: 2 }
    ],
    heroes: [
      { data: 28000000, lvl: 100, timer: 351571 },
      { data: 28000001, lvl: 101 },
      { data: 28000002, lvl: 85 },
      { data: 28000004, lvl: 48 },
      { data: 28000006, lvl: 80 },
      { data: 28000007, lvl: 24 }
    ],
    spells: [
      { data: 26000000, lvl: 9 },
      { data: 26000010, lvl: 8 }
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
      { data: 90000060, lvl: 27 }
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
  const spellsRaw = Array.isArray(data.spells) ? data.spells : [];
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

  // 3. 实时升级队列（建筑 + 英雄 + 实验室）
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
    activeUpgrades.push({
      kind: 'hero',
      name: h.name,
      fromLevel: h.level,
      toLevel: h.level + 1,
      timerSec: Number(heroesRaw.find((x) => Number(x.data) === h.id)?.timer || 0),
      timerText: h.timerText,
      boosted: false
    });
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
        boosted: false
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

  // 检测超出已知目录的新版本装备 ID（如 90000062 / 90000063）
  const unknownNewEquipments = [];
  for (const [id, lv] of equipLevelById.entries()) {
    if (!ALL_EQUIPMENT_ID_MAP[id]) {
      unknownNewEquipments.push({ id, level: lv, label: `新版本装备 #${id}` });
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
    suggestedStage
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

  // 3. 同一账号保留已有 JSON 导入的建筑队列与防御短板；切换不同账号时清空避免串号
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
    isAccountSwitch,
    source: 'official_api',
    syncedAt: String(apiPlayer.syncedAt || new Date().toISOString())
  };
}
