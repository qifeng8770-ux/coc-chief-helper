#!/usr/bin/env node
/**
 * 云端自动同步国际服全服热门大数据配兵（War Report）+ 顶流攻略博主（iTzu / Judo Sloth / Blueprint CoC）最新配兵深链
 * 自动解码 Supercell CopyArmy 参数（h英雄/p战宠/e装备/i援军兵种/d援军法术/u兵种/s法术），
 * 自动识别所需史诗英雄装备（无缝联动「缺装备排雷」），并汉化写入 web/data/live-armies.json
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { polishCocChinese } from './sync-official-news.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../web/data/live-armies.json');
const STATIC_DATA_URL = 'https://assets.clashk.ing/static_data.json';
const WARREPORT_ARMIES_URL = 'https://api.warreport.app/armies';
const WARREPORT_AUTHOR = 'War Report 大数据榜';
const FETCH_TIMEOUT_MS = 12000;
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const CREATOR_FEEDS = [
  { name: 'iTzu', channelId: 'UCLKKvlo0yK8OgWvjCiZQ3sA' },
  { name: 'Judo Sloth', channelId: 'UC85aYbNSFjsJdxfpxgQr8tA' },
  { name: 'Blueprint CoC', channelId: 'UCQJJGSWnPUCb8uKV_MoJeOA' }
];

// 装备短 ID（900000xx 的尾号 xx） -> 站内缺装备排雷 key 与中文名
const EQUIP_SHORT_MAP = {
  0: { name: '野蛮人人偶' },
  1: { name: '狂暴药水瓶' },
  2: { name: '弓箭手人偶' },
  3: { name: '隐身药水瓶' },
  4: { name: '永恒书卷' },
  5: { name: '生命宝石' },
  6: { name: '追踪飞盾' },
  7: { name: '皇家宝石' },
  8: { name: '地震靴' },
  9: { name: '野猪骑士人偶' },
  10: { key: 'giant_gauntlet', name: '巨型手套' },
  11: { name: '嗜血胡须' },
  12: { name: '急速瓶' },
  13: { key: 'rocket_spear', name: '火箭长矛' },
  14: { key: 'spiky_ball', name: '尖刺足球' },
  15: { key: 'frozen_arrow', name: '冰冻之箭' },
  16: { name: '巨石箭' },
  17: { name: '巨箭' },
  19: { key: 'heroic_torch', name: '英雄火炬' },
  20: { name: '天使人偶' },
  22: { key: 'fireball', name: '火球' },
  24: { name: '狂暴宝石' },
  32: { key: 'snake_bracelet', name: '蛇形手环' },
  34: { name: '治疗书' },
  35: { key: 'dark_crown', name: '暗黑皇冠' },
  39: { key: 'magic_mirror', name: '魔镜' },
  40: { key: 'electro_boots', name: '电靴' },
  41: { name: '熔岩气球人偶' },
  42: { name: '跟班人偶' },
  43: { name: '暗黑宝珠' },
  44: { name: '金属裤' },
  47: { name: '高贵铁拳' },
  48: { key: 'action_figure', name: '动作人偶' },
  49: { key: 'meteor_staff', name: '流星法杖' },
  50: { key: 'frost_flake', name: '冰霜薄片' },
  51: { key: 'stick_horse', name: '木马' },
  52: { name: '火焰之心' },
  53: { key: 'rocket_backpack', name: '火箭背包' },
  56: { name: '震荡冲击波' },
  57: { name: '烈焰喷射器' },
  59: { name: '雷电獠牙' },
  60: { key: 'revenge_deck', name: '复仇牌组' },
  61: { name: '传送吊坠' },
  63: { name: '暴风雪战斧' }
};

const HERO_META_BY_ID = {
  0: { short: '蛮王', full: '野蛮人之王' },
  1: { short: '女王', full: '弓箭女皇' },
  2: { short: '咏王', full: '大守护者' },
  4: { short: '闰土', full: '飞盾战神' },
  6: { short: '亡灵王', full: '亡灵王子' },
  7: { short: '龙爵', full: '飞龙公爵' }
};

const PET_SHORT_NAME = {
  0: '莱希',
  1: '大牦',
  2: '闪枭',
  3: '独角',
  4: '凤凰',
  7: '剧毒蜥蜴',
  8: '地兽',
  9: '冰牙',
  10: '灵狐',
  11: '愤怒水母',
  16: '喷嚏精',
  17: '贪婪渡鸦'
};

const HERO_MODE_NAME = {
  0: '地面',
  1: '空中'
};

const TROOP_CN = {
  // 普通圣水兵种
  Barbarian: '野蛮人',
  Archer: '弓箭手',
  Goblin: '哥布林',
  Giant: '巨人',
  'Wall Breaker': '炸弹人',
  Balloon: '气球兵',
  Wizard: '法师',
  Healer: '天使',
  Dragon: '飞龙',
  'P.E.K.K.A': '皮卡超人',
  'Baby Dragon': '飞龙宝宝',
  Miner: '掘地矿工',
  'Electro Dragon': '雷电飞龙',
  Yeti: '雪怪',
  'Dragon Rider': '龙骑士',
  'Electro Titan': '雷电泰坦',
  'Root Rider': '根蔓骑士',
  Thrower: '投矛手',
  'Meteor Golem': '流星石人',

  // 暗黑重油兵种
  Minion: '亡灵',
  'Hog Rider': '野猪骑士',
  Valkyrie: '瓦基丽武神',
  Golem: '戈仑石人',
  Witch: '女巫',
  'Lava Hound': '熔岩猎犬',
  Bowler: '巨石投手',
  'Ice Golem': '冰人',
  Headhunter: '猎头英雄',
  'Apprentice Warden': '学徒守护者',
  'Ruin Witch': '遗迹女巫',
  Druid: '德鲁伊',
  Furnace: '熔炉',

  // 超级兵种
  'Super Barbarian': '超级野蛮人',
  'Super Archer': '超级弓箭手',
  'Super Wall Breaker': '超级炸弹人',
  'Super Giant': '超级巨人',
  'Sneaky Goblin': '隐秘哥布林',
  'Super Miner': '超级矿工',
  'Rocket Balloon': '火箭气球',
  'Inferno Dragon': '地狱飞龙',
  'Super Valkyrie': '超级武神',
  'Super Witch': '超级女巫',
  'Ice Hound': '寒冰猎犬',
  'Super Bowler': '超级巨石投手',
  'Super Dragon': '超级飞龙',
  'Super Wizard': '超级法师',
  'Super Minion': '超级亡灵',
  'Super Hog Rider': '超级野猪',
  'Super Yeti': '超级雪怪',

  // 攻城机器
  'Wall Wrecker': '攻城战车',
  'Battle Blimp': '攻城飞艇',
  'Stone Slammer': '攻城大气球',
  'Siege Barracks': '攻城训练营',
  'Log Launcher': '攻城滚木车',
  'Flame Flinger': '烈焰战车',
  'Battle Drill': '攻城钻机',
  'Troop Launcher': '部队发射器',
  'Sky Wagon': '天空战车',

  // 19 本军团兵营 12 种小队兵种
  'Barch Squad': '蛮弓小队',
  'Giant Wizard Squad': '胖法小队',
  'Wall Breaker Squad': '炸弹小队',
  'Minion Squad': '亡灵小队',
  'Balloon Squad': '气球小队',
  'Golem Witch Squad': '石巫小队',
  'Hog Rider Squad': '野猪小队',
  'Miner Squad': '矿工小队',
  'Healer Squad': '天使小队',
  'P.E.K.K.A Titan Squad': '皮卡泰坦小队',
  'Dragons Squad': '飞龙小队',
  'Baby Dragon Squad': '龙宝小队',

  // 限时活动兵种（覆盖 static_data.json 全部家乡 seasonal troops）
  'Ice Wizard': '寒冰法师',
  'Battle Ram': '攻城槌',
  'Royal Ghost': '皇家幽灵',
  'Pumpkin Barbarian': '南瓜野蛮人',
  'Giant Skeleton': '骷髅巨人',
  'Skeleton Barrel': '骷髅气球',
  'M.E.C.H.A': '机甲战士',
  'Party Wizard': '派对法师',
  'Ram Rider': '蛮羊骑士',
  Barcher: '蛮弓混合兵',
  'Witch Golem': '石巫混合兵',
  'Hog Wizard': '猪法混合兵',
  Lavaloon: '狗球混合兵',
  'C.O.O.K.I.E': '饼干皮卡',
  Firecracker: '烟花炮手',
  'Azure Dragon': '苍龙',
  'Barbarian Kicker': '足球野蛮人',
  'Giant Thrower': '巨型投手',
  'Broom Witch': '扫帚女巫',
  'Ice Minion': '寒冰亡灵',
  'Debt Collector': '讨债哥布林',
  'Snake Barrel': '毒蛇木桶',
  'Giant Giant': '超级巨巨人',
  'K.A.N.E': '凯恩机甲',
  'The Disarmer': '缴械瓦基丽',
  YEETer: '抛投雪怪',
  'Elephant Rider': '象骑士',
  'Yeti Undertaker': '掘墓雪怪',
  'Totem Thrower': '图腾投手'
};

// 按 static_data.json 家乡兵种真实短 ID（_id - 4000000）全量映射兜底
const TROOP_CN_BY_ID = {
  0: '野蛮人',
  1: '弓箭手',
  2: '哥布林',
  3: '巨人',
  4: '炸弹人',
  5: '气球兵',
  6: '法师',
  7: '天使',
  8: '飞龙',
  9: '皮卡超人',
  10: '亡灵',
  11: '野猪骑士',
  12: '瓦基丽武神',
  13: '戈仑石人',
  15: '女巫',
  17: '熔岩猎犬',
  22: '巨石投手',
  23: '飞龙宝宝',
  24: '掘地矿工',
  26: '超级野蛮人',
  27: '超级弓箭手',
  28: '超级炸弹人',
  29: '超级巨人',
  30: '寒冰法师',
  45: '攻城槌',
  47: '皇家幽灵',
  48: '南瓜野蛮人',
  50: '骷髅巨人',
  51: '攻城战车',
  52: '攻城飞艇',
  53: '雪怪',
  55: '隐秘哥布林',
  56: '超级矿工',
  57: '火箭气球',
  58: '冰人',
  59: '雷电飞龙',
  61: '骷髅气球',
  62: '攻城大气球',
  63: '地狱飞龙',
  64: '超级武神',
  65: '龙骑士',
  66: '超级女巫',
  67: '机甲战士',
  72: '派对法师',
  75: '攻城训练营',
  76: '寒冰猎犬',
  80: '超级巨石投手',
  81: '超级飞龙',
  82: '猎头英雄',
  83: '超级法师',
  84: '超级亡灵',
  87: '攻城滚木车',
  91: '烈焰战车',
  92: '攻城钻机',
  94: '蛮羊骑士',
  95: '雷电泰坦',
  97: '学徒守护者',
  98: '超级野猪',
  101: '蛮弓混合兵',
  102: '石巫混合兵',
  103: '猪法混合兵',
  104: '狗球混合兵',
  109: '遗迹女巫',
  110: '根蔓骑士',
  118: '饼干皮卡',
  119: '烟花炮手',
  120: '苍龙',
  121: '足球野蛮人',
  122: '巨型投手',
  123: '德鲁伊',
  125: '扫帚女巫',
  130: '寒冰亡灵',
  132: '投矛手',
  135: '部队发射器',
  136: '讨债哥布林',
  142: '毒蛇木桶',
  147: '超级雪怪',
  150: '熔炉',
  156: '超级巨巨人',
  157: '凯恩机甲',
  158: '缴械瓦基丽',
  159: '抛投雪怪',
  167: '流星石人',
  177: '流星石人',
  185: '象骑士',
  188: '天空战车',
  190: '掘墓雪怪',
  194: '图腾投手',
  195: '蛮弓小队',
  196: '胖法小队',
  197: '炸弹小队',
  198: '亡灵小队',
  199: '气球小队',
  200: '石巫小队',
  201: '野猪小队',
  202: '矿工小队',
  203: '天使小队',
  204: '皮卡泰坦小队',
  205: '飞龙小队',
  206: '龙宝小队'
};

const SPELL_CN = {
  'Lightning Spell': '闪电法术',
  'Healing Spell': '治疗法术',
  'Rage Spell': '狂暴法术',
  'Jump Spell': '弹跳法术',
  'Freeze Spell': '冰冻法术',
  "Santa's Surprise": '圣诞奇袭',
  'Poison Spell': '毒药法术',
  'Earthquake Spell': '地震法术',
  'Haste Spell': '急速法术',
  'Clone Spell': '镜像法术',
  'Skeleton Spell': '骷髅法术',
  'Bat Spell': '蝙蝠法术',
  'Invisibility Spell': '隐身法术',
  'Recall Spell': '召回法术',
  'Overgrowth Spell': '根蔓覆地法术',
  'Bag of Frostmites': '冰螨袋法术',
  'Revive Spell': '复活法术',
  'Ice Block Spell': '冰块法术',
  'Totem Spell': '图腾法术',
  'Angry Spell': '狂怒法术',
  'Heroic Spell': '英勇法术'
};

// 按 static_data.json 全部法术真实短 ID（_id - 26000000）全量映射兜底
const SPELL_CN_BY_ID = {
  0: '闪电法术',
  1: '治疗法术',
  2: '狂暴法术',
  3: '弹跳法术',
  5: '冰冻法术',
  6: '圣诞奇袭',
  9: '毒药法术',
  10: '地震法术',
  11: '急速法术',
  16: '镜像法术',
  17: '骷髅法术',
  28: '蝙蝠法术',
  35: '隐身法术',
  53: '召回法术',
  70: '根蔓覆地法术',
  73: '冰螨袋法术',
  98: '复活法术',
  109: '冰块法术',
  120: '图腾法术',
  123: '狂怒法术',
  153: '英勇法术'
};

const AIR_KEYWORDS = ['Dragon', 'Balloon', 'Lava Hound', 'Ice Hound', 'Minion', 'Dragon Rider', 'Electro Dragon', 'Super Dragon', 'Super Minion', 'Lavaloon', 'Broom Witch'];
const SIEGE_SHORT_IDS = new Set([51, 52, 62, 75, 87, 91, 92, 135, 188]);
const SQUAD_HOUSING_SPACE = {
  195: 15,
  196: 25,
  197: 8,
  198: 12,
  199: 16,
  200: 55,
  201: 48,
  202: 48,
  203: 70,
  204: 44,
  205: 85,
  206: 24
};

// War Report 常见英文流派词与复数别名 -> 地道中文流派名
const WARREPORT_ARCHETYPE_CN = {
  'p.e.k.k.a titan squad': '皮卡泰坦小队',
  'pekka titan squad': '皮卡泰坦小队',
  'balloon squad': '气球小队',
  'dragons squad': '飞龙小队',
  'dragon squad': '飞龙小队',
  'baby dragon squad': '龙宝小队',
  'barch squad': '蛮弓小队',
  'giant wizard squad': '胖法小队',
  'wall breaker squad': '炸弹小队',
  'minion squad': '亡灵小队',
  'golem witch squad': '石巫小队',
  'hog rider squad': '野猪小队',
  'miner squad': '矿工小队',
  'healer squad': '天使小队',
  dragons: '飞龙',
  'root riders': '根蔓骑士',
  'root rider': '根蔓骑士',
  'electro dragons': '雷电飞龙',
  'electro dragon': '雷电飞龙',
  'dragon riders': '龙骑士',
  'dragon rider': '龙骑士',
  'rocket balloons': '火箭气球',
  'rocket balloon': '火箭气球',
  'super yetis': '超级雪怪',
  'super yeti': '超级雪怪',
  'super witches': '超级女巫',
  'super witch': '超级女巫',
  'super bowlers': '超级巨石投手',
  'super bowler': '超级巨石投手',
  'super dragons': '超级飞龙',
  'super dragon': '超级飞龙',
  'super miners': '超级矿工',
  'super miner': '超级矿工',
  'super archers': '超级弓箭手',
  'super archer': '超级弓箭手',
  'super wizards': '超级法师',
  'super wizard': '超级法师',
  'super barbarians': '超级野蛮人',
  'super hog riders': '超级野猪',
  'super valkyries': '超级武神',
  'super minions': '超级亡灵',
  'sneaky goblins': '隐秘哥布林',
  'inferno dragons': '地狱飞龙',
  'electro titans': '雷电泰坦',
  'meteor golems': '流星石人',
  'ruin witches': '遗迹女巫',
  'ruin witch': '遗迹女巫',
  throwers: '投矛手',
  thrower: '投矛手',
  healers: '天使',
  healer: '天使推进',
  druids: '德鲁伊',
  furnaces: '熔炉',
  yetis: '雪怪',
  miners: '矿工',
  'hog riders': '野猪骑士',
  balloons: '气球兵',
  witches: '女巫',
  golems: '戈仑石人',
  bowlers: '巨石投手',
  valkyries: '武神',
  lavaloon: '狗球',
  lalo: '狗球',
  hybrid: '矿猪混合',
  hydra: '飞龙龙骑',
  fireball: '火球',
  'queen charge': '天女',
  qc: '天女',
  'warden walk': '天咏',
  blizzard: '超法飞艇',
  smash: '强推',
  spam: '平推',
  clone: '镜像',
  blimp: '飞艇',
  mass: '纯'
};

const TROOP_CN_LOWER = Object.fromEntries(
  Object.entries(TROOP_CN).map(([en, cn]) => [en.toLowerCase(), cn])
);

function resolveTroopCnName(shortId, meta) {
  const enName = meta?.name || '';
  const mapped = (enName && TROOP_CN[enName]) || TROOP_CN_BY_ID[shortId] || '';
  if (mapped && !/[A-Za-z]/.test(mapped)) return mapped;
  return `兵种#${shortId}`;
}

function resolveSpellCnName(shortId, meta) {
  const enName = meta?.name || '';
  const mapped = (enName && SPELL_CN[enName]) || SPELL_CN_BY_ID[shortId] || '';
  if (mapped && !/[A-Za-z]/.test(mapped)) return mapped;
  return `法术#${shortId}`;
}

function isSiegeUnit(shortId, meta) {
  const enName = meta?.name || '';
  return Boolean(
    SIEGE_SHORT_IDS.has(shortId) ||
      meta?.is_siege ||
      meta?.production_building === 'Workshop' ||
      /Wrecker|Blimp|Slammer|Siege Barracks|Launcher|Flinger|Drill|Wagon/i.test(enName)
  );
}

function parseUnitPairs(section) {
  const pairs = [];
  for (const part of String(section || '').split('-').filter(Boolean)) {
    const m = /^(\d+)x(\d+)$/.exec(part);
    if (!m) continue;
    pairs.push({ count: Number(m[1]), shortId: Number(m[2]) });
  }
  return pairs;
}

export function extractArmyParamFromUrl(urlOrParam = '') {
  const raw = String(urlOrParam || '').trim();
  if (!raw) return '';
  const m = /[?&]army=([0-9a-zA-Z_-]+)/i.exec(raw);
  return m ? m[1] : raw;
}

export function decodeArmyParam(armyParam, staticLookup) {
  const { troopByShortId = {}, spellByShortId = {} } = staticLookup || {};
  const raw = String(armyParam || '');

  const uSection = raw.match(/u([0-9x-]+)/i)?.[1] || '';
  const sSection = raw.match(/s([0-9x-]+)/i)?.[1] || '';
  const iSection = raw.match(/i([0-9x-]+)/i)?.[1] || '';
  const dSection = raw.match(/d([0-9x-]+)/i)?.[1] || '';
  const hSection = raw.match(/h([^idus]+)/i)?.[1] || '';

  const troops = [];
  const siegeMachines = [];
  let housingSpace = 0;
  let airSpace = 0;
  let hasSuperTroop = false;

  for (const { count, shortId } of parseUnitPairs(uSection)) {
    const meta = troopByShortId[shortId];
    const enName = meta?.name || '';
    const cnName = resolveTroopCnName(shortId, meta);
    if (isSiegeUnit(shortId, meta)) {
      if (!siegeMachines.includes(cnName)) siegeMachines.push(cnName);
      continue;
    }
    if (meta?.is_super || meta?.super_troop || /^Super |^Sneaky /i.test(enName)) {
      hasSuperTroop = true;
    }
    const unitSpace = Number(meta?.housing_space || SQUAD_HOUSING_SPACE[shortId] || 0);
    const space = unitSpace * count;
    housingSpace += space;
    if (meta?.is_flying || (enName && AIR_KEYWORDS.some((k) => enName.includes(k)))) {
      airSpace += space;
    }
    troops.push({ name: cnName, count, icon: `./assets/units/u_${shortId}.png`, _space: space });
  }

  const spells = [];
  let spellSpace = 0;
  for (const { count, shortId } of parseUnitPairs(sSection)) {
    const meta = spellByShortId[shortId];
    const cnName = resolveSpellCnName(shortId, meta);
    const space = Number(meta?.housing_space || 1) * count;
    spellSpace += space;
    spells.push({ name: cnName, count, icon: `./assets/units/s_${shortId}.png`, _space: space });
  }

  // 解析部落城堡援军兵种/攻城（i...）与援军法术（d...）
  const ccTroops = [];
  const ccSiegeMachines = [];
  for (const { count, shortId } of parseUnitPairs(iSection)) {
    const meta = troopByShortId[shortId];
    const cnName = resolveTroopCnName(shortId, meta);
    if (isSiegeUnit(shortId, meta) && !ccSiegeMachines.includes(cnName)) {
      ccSiegeMachines.push(cnName);
    }
    ccTroops.push({ name: cnName, count, icon: `./assets/units/u_${shortId}.png` });
  }

  const ccSpells = [];
  for (const { count, shortId } of parseUnitPairs(dSection)) {
    const meta = spellByShortId[shortId];
    const cnName = resolveSpellCnName(shortId, meta);
    ccSpells.push({ name: cnName, count, icon: `./assets/units/s_${shortId}.png` });
  }

  const ccTroopText = ccTroops.map((t) => `${t.name}×${t.count}`).join('、');
  const ccSpellText = ccSpells.map((s) => `${s.name}×${s.count}`).join('、');
  const ccParts = [ccTroopText, ccSpellText].filter(Boolean);
  const ccNote = ccParts.length > 0 ? `援军建议：${ccParts.join(' / ')}` : '';

  // 解析出战英雄、咏王空地模式、搭配战宠与双装备（如 h4p10e40_50-1p9e39_48 或 h2m1p16e4_5）
  const requiredEquipments = new Set();
  const heroHints = [];
  const heroLoadout = [];
  for (const seg of hSection.split('-').filter(Boolean)) {
    const hMatch = /^(\d+)/.exec(seg);
    if (!hMatch) continue;
    const heroId = Number(hMatch[1]);
    const heroMeta = HERO_META_BY_ID[heroId];
    const heroName = heroMeta?.short || `英雄#${heroId}`;
    const heroFullName = heroMeta?.full || heroName;
    const heroIcon = heroMeta ? `./assets/heroes/h_${heroId}.png` : '';

    const mMatch = /m(\d+)/i.exec(seg);
    const mode = mMatch ? HERO_MODE_NAME[Number(mMatch[1])] || '' : '';

    const pMatch = /p(\d+)/i.exec(seg);
    const petId = pMatch ? Number(pMatch[1]) : null;
    const petName = petId !== null ? PET_SHORT_NAME[petId] || `战宠#${petId}` : '';
    const petIcon = petId !== null && PET_SHORT_NAME[petId] ? `./assets/pets/p_${petId}.png` : '';

    const eMatch = /e(\d+)(?:_(\d+))?/i.exec(seg);
    const eqNames = [];
    const equipments = [];
    if (eMatch) {
      for (const eqRaw of [eMatch[1], eMatch[2]].filter(Boolean)) {
        const eqId = Number(eqRaw);
        const eqMeta = EQUIP_SHORT_MAP[eqId];
        const eqName = eqMeta?.name || `装备#${eqId}`;
        const eqKey = eqMeta?.key || '';
        const eqIcon = eqMeta ? `./assets/equipment/e_${eqId}.png` : '';
        equipments.push({ id: eqId, key: eqKey, name: eqName, icon: eqIcon });
        eqNames.push(eqName);
        if (eqKey) requiredEquipments.add(eqKey);
      }
    }

    heroLoadout.push({
      heroId,
      heroName,
      heroFullName,
      heroIcon,
      mode,
      petId,
      petName,
      petIcon,
      equipments
    });

    if (heroName && eqNames.length > 0) {
      heroHints.push(`${heroName}(${eqNames.join('+')})`);
    }
  }

  let style = 'ground';
  if (troops.some((t) => t.name === '隐秘哥布林' && t.count >= 40)) {
    style = 'farming';
  } else if (housingSpace > 0 && airSpace / housingSpace >= 0.45) {
    style = 'air';
  } else if (housingSpace > 0 && airSpace / housingSpace >= 0.2) {
    style = 'hybrid';
  }

  // 按总人口占比优先、数量次之排序，完整保留全部兵种与法术（不截断）
  troops.sort((a, b) => b._space - a._space || b.count - a.count);
  spells.sort((a, b) => b._space - a._space || b.count - a.count);
  const effectiveSieges = siegeMachines.length > 0 ? siegeMachines : ccSiegeMachines;

  return {
    troops: troops.map(({ name, count, icon }) => ({ name, count, icon })),
    spells: spells.map(({ name, count, icon }) => ({ name, count, icon })),
    ccTroops,
    ccSpells,
    ccNote,
    siegeMachine: effectiveSieges.slice(0, 2).join(' / ') || '自选攻城机器',
    housingSpace: housingSpace || 340,
    spellSpace: spellSpace || 11,
    style,
    requiredEquipments: Array.from(requiredEquipments),
    requiredConditions: hasSuperTroop ? ['super_troop'] : [],
    heroLoadout,
    heroesHint: heroHints.join(' · ') || '点击链接直接导入完整英雄与装备配比'
  };
}

export function decodeCopyArmyUrl(urlOrParam, staticLookup) {
  return decodeArmyParam(extractArmyParamFromUrl(urlOrParam), staticLookup);
}

export function buildArmyCoreSignature(armyParam, staticLookup) {
  const { troopByShortId = {} } = staticLookup || {};
  const raw = extractArmyParamFromUrl(armyParam);
  const uSection = raw.match(/u([0-9x-]+)/i)?.[1] || '';
  const sSection = raw.match(/s([0-9x-]+)/i)?.[1] || '';

  const uPairs = parseUnitPairs(uSection)
    .filter(({ shortId }) => !isSiegeUnit(shortId, troopByShortId[shortId]))
    .sort((a, b) => a.shortId - b.shortId || a.count - b.count)
    .map(({ shortId, count }) => `${count}x${shortId}`);

  const sPairs = parseUnitPairs(sSection)
    .sort((a, b) => a.shortId - b.shortId || a.count - b.count)
    .map(({ shortId, count }) => `${count}x${shortId}`);

  return `u:${uPairs.join('-')}|s:${sPairs.join('-')}`;
}

export function buildStableArmyId(sourcePrefix, armyParam, staticLookup) {
  const coreSig = buildArmyCoreSignature(armyParam, staticLookup);
  const normalized = coreSig !== 'u:|s:' ? coreSig : extractArmyParamFromUrl(armyParam).trim().toLowerCase();
  const hash10 = createHash('sha1').update(normalized).digest('hex').slice(0, 10);
  const prefix = sourcePrefix === 'wr' ? 'wr' : 'yt';
  return `live_army_${prefix}_${hash10}`;
}

function translateArchetypeSegment(segment) {
  const cleaned = String(segment || '').trim();
  if (!cleaned) return '';
  if (!/[A-Za-z]/.test(cleaned)) return cleaned;

  const lower = cleaned.toLowerCase();
  if (WARREPORT_ARCHETYPE_CN[lower]) return WARREPORT_ARCHETYPE_CN[lower];
  if (TROOP_CN_LOWER[lower]) return TROOP_CN_LOWER[lower];

  // 处理 "Mass xxx" 前缀
  if (/^mass\s+/i.test(cleaned)) {
    const rest = translateArchetypeSegment(cleaned.replace(/^mass\s+/i, ''));
    if (rest) return `纯${rest}`;
  }

  // 处理英文复数形式（ies -> y / es / s）
  const singularCandidates = [];
  if (lower.endsWith('ies')) singularCandidates.push(`${lower.slice(0, -3)}y`);
  if (lower.endsWith('es')) singularCandidates.push(lower.slice(0, -2));
  if (lower.endsWith('s')) singularCandidates.push(lower.slice(0, -1));
  for (const cand of singularCandidates) {
    if (WARREPORT_ARCHETYPE_CN[cand]) return WARREPORT_ARCHETYPE_CN[cand];
    if (TROOP_CN_LOWER[cand]) return TROOP_CN_LOWER[cand];
  }

  // 词组拆分替换（按键长降序避免局部错配）
  const allEntries = Object.entries({ ...TROOP_CN_LOWER, ...WARREPORT_ARCHETYPE_CN }).sort(
    (a, b) => b[0].length - a[0].length
  );
  let replaced = cleaned;
  for (const [enKey, cnVal] of allEntries) {
    const escaped = enKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![A-Za-z])${escaped}(?![A-Za-z])`, 'gi');
    replaced = replaced.replace(re, cnVal);
  }
  replaced = replaced.replace(/\s+/g, '');
  if (replaced && !/[A-Za-z]/.test(replaced)) return replaced;

  return '';
}

export function translateWarReportName(nameEn, decoded) {
  const parts = String(nameEn || '')
    .split(/\s*(?:&|\+|\/|,)\s*/)
    .map((seg) => translateArchetypeSegment(seg))
    .filter(Boolean);

  let base = '';
  if (parts.length === 1) {
    base = parts[0];
  } else if (parts.length >= 2) {
    // 若单段是通用「天使推进」，在组合名里简写为「天使」（如「天使投矛手」）
    base = parts.map((p) => (p === '天使推进' ? '天使' : p)).join('');
  }

  if (!base || /[A-Za-z]/.test(base)) {
    const coreNames = (decoded?.troops || [])
      .slice(0, 2)
      .map((t) => t.name)
      .filter((n) => n && !/[A-Za-z]/.test(n));
    base = coreNames.join('') || '高胜率主流';
  }

  if (!/(流|推进|平推|混合|强推)$/.test(base)) {
    base = `${base}流`;
  }
  return base;
}

export function formatWarReportTitle(entry, townHall, decoded) {
  const archetypeZh = translateWarReportName(entry?.name, decoded);
  const statBits = [];
  if (Number.isFinite(Number(entry?.percentage))) {
    statBits.push(`${Number(entry.percentage).toFixed(1)}%登场`);
  }
  if (Number.isFinite(Number(entry?.averageStars))) {
    statBits.push(`均${Number(entry.averageStars).toFixed(2)}★`);
  }
  const suffix = statBits.length > 0 ? `（${statBits.join(' · ')}）` : '';
  return `TH${townHall} 全服热门 · ${archetypeZh}${suffix}`;
}

function polishArmyTitle(title) {
  return polishCocChinese(String(title || ''))
    .replace(/\bQC\s*Hybrid\b/gi, '天女矿猪混合')
    .replace(/\bQC\b/gi, '天女')
    .replace(/\bHybrid\b/gi, '矿猪混合')
    .replace(/治疗者/g, '天使')
    .replace(/投掷者/g, '投矛手')
    .trim();
}

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      headers: { 'User-Agent': UA, ...(options.headers || {}) },
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWarReportArmies(staticLookup, options = {}) {
  const timeoutMs = options.timeoutMs || FETCH_TIMEOUT_MS;
  const today = options.today || new Date().toISOString().slice(0, 10);
  const defaultTownHall = options.defaultTownHall || 19;

  try {
    const res = await fetchWithTimeout(WARREPORT_ARMIES_URL, {}, timeoutMs);
    if (!res.ok) {
      console.warn(`[skip warreport] HTTP ${res.status}`);
      return [];
    }
    const rawList = await res.json();
    if (!Array.isArray(rawList)) {
      console.warn('[skip warreport] unexpected non-array payload');
      return [];
    }

    const items = [];
    for (let idx = 0; idx < rawList.length; idx += 1) {
      const entry = rawList[idx];
      if (!entry || (!entry.armyShareCode && !entry.armyLink)) continue;

      const copyUrl =
        entry.armyLink ||
        `https://link.clashofclans.com/en?action=CopyArmy&army=${entry.armyShareCode}`;
      const armyParam = entry.armyShareCode || extractArmyParamFromUrl(copyUrl);
      const decoded = decodeArmyParam(armyParam, staticLookup);
      if (decoded.troops.length === 0) continue;

      const townHall = defaultTownHall;
      const useCount = Number.isFinite(Number(entry.useCount)) ? Math.round(Number(entry.useCount)) : 0;
      const percentage = Number.isFinite(Number(entry.percentage))
        ? Number(Number(entry.percentage).toFixed(2))
        : 0;
      const averageStars = Number.isFinite(Number(entry.averageStars))
        ? Number(Number(entry.averageStars).toFixed(2))
        : 0;
      const averageDestruction = Number.isFinite(Number(entry.averageDestruction))
        ? Number(Number(entry.averageDestruction).toFixed(2))
        : 0;

      const ccSentence = decoded.ccNote ? ` ${decoded.ccNote}。` : '';

      items.push({
        id: buildStableArmyId('wr', armyParam, staticLookup),
        townHall,
        style: decoded.style,
        difficulty: decoded.requiredEquipments.length >= 3 ? '进阶' : '中等',
        title: formatWarReportTitle(entry, townHall, decoded),
        summary: `War Report 全服实战大数据（${useCount}场样本 · 登场率${percentage.toFixed(1)}% · 均${averageStars.toFixed(2)}★ · 摧毁${averageDestruction.toFixed(1)}%），一键导入完整兵种、法术、英雄与援军。${ccSentence}`,
        ccNote: decoded.ccNote,
        housingSpace: decoded.housingSpace,
        spellSpace: decoded.spellSpace,
        requiredEquipments: decoded.requiredEquipments,
        requiredConditions: decoded.requiredConditions,
        alternativeTip:
          '数据来源 War Report（warreport.app）每日传奇杯/全服高分段实测统计，点击下方按钮即可直达游戏导入完整配兵与援军。',
        troops: decoded.troops,
        spells: decoded.spells,
        ccTroops: decoded.ccTroops,
        ccSpells: decoded.ccSpells,
        siegeMachine: decoded.siegeMachine,
        heroLoadout: decoded.heroLoadout,
        heroesHint: decoded.heroesHint,
        copyUrl,
        videoUrl: '',
        creator: WARREPORT_AUTHOR,
        author: WARREPORT_AUTHOR,
        publishDate: today,
        source: 'live',
        sourceUrl: 'https://warreport.app',
        stats: {
          useCount,
          percentage,
          averageStars,
          averageDestruction
        },
        _coreSignature: buildArmyCoreSignature(armyParam, staticLookup)
      });
    }

    return items;
  } catch (err) {
    console.warn(`[skip warreport] ${err?.name === 'AbortError' ? 'timeout' : err.message}`);
    return [];
  }
}

async function translateTitleToZh(titleEn) {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(titleEn)}`;
    const res = await fetchWithTimeout(url, {}, 8000);
    if (!res.ok) return titleEn;
    const data = await res.json();
    const out = Array.isArray(data?.[0]) ? data[0].map((s) => s?.[0] || '').join('') : '';
    return out ? polishArmyTitle(out) : titleEn;
  } catch (err) {
    return titleEn;
  }
}

async function fetchCreatorFeedArmies(creator, staticLookup, oldMap) {
  const results = [];
  try {
    const res = await fetchWithTimeout(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${creator.channelId}`,
      {},
      FETCH_TIMEOUT_MS
    );
    if (!res.ok) return results;
    const xml = (await res.text()).replace(/&amp;/g, '&');
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];

    for (const m of entries) {
      const block = m[1];
      const titleEn = (block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').trim();
      const videoUrl = block.match(/<link rel="alternate" href="([^"]+)"/)?.[1] || '';
      const publishDate = (block.match(/<published>([^<]+)<\/published>/)?.[1] || '').slice(0, 10);
      const armyLinks = [
        ...block.matchAll(/https?:\/\/link\.clashofclans\.com\/[^\s<>"']+CopyArmy&army=([0-9a-zA-Z_-]+)/gi)
      ];

      const thMatch = /\bTH\s*(\d{1,2})\b|Town\s*Hall\s*(\d{1,2})/i.exec(titleEn);
      const townHall = thMatch ? Number(thMatch[1] || thMatch[2]) : 19;

      for (let idx = 0; idx < armyLinks.length; idx += 1) {
        const fullUrl = armyLinks[idx][0];
        const armyParam = armyLinks[idx][1];

        const decoded = decodeArmyParam(armyParam, staticLookup);
        if (decoded.troops.length === 0) continue;

        const cached = oldMap.get(fullUrl);
        const titleZhBase = cached?.title ? polishArmyTitle(cached.title) : await translateTitleToZh(titleEn);
        const suffix = armyLinks.length > 1 && !cached ? `（方案 ${idx + 1}）` : '';
        const ccSentence = decoded.ccNote ? ` ${decoded.ccNote}。` : '';

        results.push({
          id: buildStableArmyId('yt', armyParam, staticLookup),
          townHall,
          style: decoded.style,
          difficulty: decoded.requiredEquipments.length >= 3 ? '进阶' : '中等',
          title: `${titleZhBase}${suffix}`,
          summary: `${creator.name} 实测分享（${publishDate}）：一键导入完整兵种、法术、英雄与装备配置。${ccSentence}`,
          ccNote: decoded.ccNote,
          housingSpace: decoded.housingSpace,
          spellSpace: decoded.spellSpace,
          requiredEquipments: decoded.requiredEquipments,
          requiredConditions: decoded.requiredConditions,
          alternativeTip: `原教学视频由 ${creator.name} 发布，点击下方「看视频教程」可查看详细下兵节奏。`,
          troops: decoded.troops,
          spells: decoded.spells,
          ccTroops: decoded.ccTroops,
          ccSpells: decoded.ccSpells,
          siegeMachine: decoded.siegeMachine,
          heroLoadout: decoded.heroLoadout,
          heroesHint: decoded.heroesHint,
          copyUrl: fullUrl,
          videoUrl,
          creator: creator.name,
          author: creator.name,
          publishDate,
          source: 'live',
          _coreSignature: buildArmyCoreSignature(armyParam, staticLookup)
        });
      }
    }
  } catch (err) {
    console.warn(`[skip creator] ${creator.name}: ${err?.name === 'AbortError' ? 'timeout' : err.message}`);
  }
  return results;
}

async function main() {
  // 1. 拉取 static_data.json 建立全兵种/法术短 ID 字典
  const staticRes = await fetchWithTimeout(STATIC_DATA_URL, {}, 20000);
  if (!staticRes.ok) throw new Error(`HTTP ${staticRes.status} static_data.json`);
  const staticJson = await staticRes.json();

  const troopByShortId = {};
  for (const t of staticJson.troops || []) {
    if (t.village === 'home') {
      const shortId = Number(t._id) - 4000000;
      if (shortId >= 0) troopByShortId[shortId] = t;
    }
  }
  const spellByShortId = {};
  for (const s of staticJson.spells || []) {
    const shortId = Number(s._id) - 26000000;
    if (shortId >= 0) spellByShortId[shortId] = s;
  }
  const staticLookup = { troopByShortId, spellByShortId };

  // 读取已有翻译缓存避免重复翻译
  const oldMap = new Map();
  if (fs.existsSync(OUT_FILE)) {
    try {
      const prev = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
      for (const item of prev.items || []) {
        if (item.author !== WARREPORT_AUTHOR && item.creator !== WARREPORT_AUTHOR) {
          oldMap.set(item.copyUrl, item);
        }
      }
    } catch (err) {
      // 忽略缓存错误
    }
  }

  const today = new Date().toISOString().slice(0, 10);

  // 2. 并行拉取 War Report 全服大数据榜 + 3 个 YouTube 职业频道源（互不阻塞，单源失败优雅降级）
  const [warReportItems, ...creatorBatches] = await Promise.all([
    fetchWarReportArmies(staticLookup, { today, defaultTownHall: 19 }),
    ...CREATOR_FEEDS.map((creator) => fetchCreatorFeedArmies(creator, staticLookup, oldMap))
  ]);

  const youtubeItems = creatorBatches
    .flat()
    .sort((a, b) => (b.publishDate || '').localeCompare(a.publishDate || ''));

  // 3. 按 copyUrl 与核心兵种/法术签名去重合并：优先保留 War Report 统计数据，并融合匹配的职业视频链接
  const merged = [];
  const byUrl = new Map();
  const bySignature = new Map();

  for (const item of warReportItems) {
    const urlKey = item.copyUrl;
    const sigKey = item._coreSignature;
    if (byUrl.has(urlKey) || (sigKey && bySignature.has(sigKey))) continue;
    byUrl.set(urlKey, item);
    if (sigKey) bySignature.set(sigKey, item);
    merged.push(item);
  }

  for (const item of youtubeItems) {
    const urlKey = item.copyUrl;
    const sigKey = item._coreSignature;
    const existing = byUrl.get(urlKey) || (sigKey ? bySignature.get(sigKey) : null);
    if (existing) {
      // 若与 War Report 榜内配兵核心一致，把职业博主的实战视频合并挂载上去
      if (!existing.videoUrl && item.videoUrl) {
        existing.videoUrl = item.videoUrl;
        existing.alternativeTip = `${existing.alternativeTip} 已自动关联 ${item.creator} 实战教学视频，点击下方链接即可查看打法节奏。`;
      }
      continue;
    }
    byUrl.set(urlKey, item);
    if (sigKey) bySignature.set(sigKey, item);
    merged.push(item);
  }

  // 清理内部临时字段，保留基于内容哈希的稳定收藏 ID
  const finalItems = merged.slice(0, 36).map(({ _coreSignature, ...clean }) => clean);

  const warReportCount = finalItems.filter((x) => x.author === WARREPORT_AUTHOR).length;
  const ytCount = finalItems.length - warReportCount;

  const output = {
    updatedAt: today,
    source:
      warReportCount > 0
        ? 'War Report 全服大数据榜 + iTzu / Judo Sloth / Blueprint CoC 实测配兵'
        : 'iTzu / Judo Sloth / Blueprint CoC 官方实测配兵',
    count: finalItems.length,
    items: finalItems
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(
    `Synced ${output.items.length} live armies (War Report: ${warReportCount}, YouTube Pro: ${ytCount}) -> ${OUT_FILE}`
  );
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[sync-live-armies] failed:', err.message);
    process.exitCode = 1;
  });
}
