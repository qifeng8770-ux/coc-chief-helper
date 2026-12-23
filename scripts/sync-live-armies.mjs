#!/usr/bin/env node
/**
 * 云端自动抓取国际服顶流攻略博主（iTzu / Judo Sloth / Blueprint CoC）最新配兵深链
 * 自动解码 Supercell CopyArmy 参数（h英雄/p战宠/e装备/u兵种/s法术），
 * 自动识别所需史诗英雄装备（无缝联动「缺装备排雷」），并翻译标题写入 web/data/live-armies.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { polishCocChinese } from './sync-official-news.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../web/data/live-armies.json');
const STATIC_DATA_URL = 'https://assets.clashk.ing/static_data.json';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const CREATOR_FEEDS = [
  { name: 'iTzu', channelId: 'UCLKKvlo0yK8OgWvjCiZQ3sA' },
  { name: 'Judo Sloth', channelId: 'UC85aYbNSFjsJdxfpxgQr8tA' },
  { name: 'Blueprint CoC', channelId: 'UCQJJGSWnPUCb8uKV_MoJeOA' }
];

// 装备短 ID（900000xx 的尾号 xx） -> 站内缺装备排雷 key 与中文名
const EQUIP_SHORT_MAP = {
  4: { name: '永恒书卷' },
  5: { name: '生命宝石' },
  6: { name: '追踪飞盾' },
  8: { name: '地震靴' },
  10: { key: 'giant_gauntlet', name: '巨型手套' },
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
  43: { name: '暗黑宝珠' },
  44: { name: '金属裤' },
  48: { key: 'action_figure', name: '动作人偶' },
  49: { key: 'meteor_staff', name: '流星法杖' },
  50: { key: 'frost_flake', name: '冰霜薄片' },
  51: { key: 'stick_horse', name: '木马' },
  52: { name: '火焰之心' },
  53: { key: 'rocket_backpack', name: '火箭背包' },
  56: { name: '震荡冲击波' },
  57: { name: '烈焰喷射器' },
  59: { name: '雷电獠牙' },
  60: { key: 'revenge_deck', name: '复仇牌组' }
};

const HERO_SHORT_NAME = {
  0: '蛮王',
  1: '女王',
  2: '咏王',
  4: '闰土',
  6: '亡灵王',
  7: '龙爵'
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

export function decodeArmyParam(armyParam, staticLookup) {
  const { troopByShortId, spellByShortId } = staticLookup;

  const uSection = armyParam.match(/u([0-9x-]+)/i)?.[1] || '';
  const sSection = armyParam.match(/s([0-9x-]+)/i)?.[1] || '';
  const hSection = armyParam.match(/h([0-9a-z_-]+)/i)?.[1] || '';

  const troops = [];
  const siegeMachines = [];
  let housingSpace = 0;
  let airSpace = 0;
  let hasSuperTroop = false;

  for (const part of uSection.split('-').filter(Boolean)) {
    const m = /^(\d+)x(\d+)$/.exec(part);
    if (!m) continue;
    const count = Number(m[1]);
    const shortId = Number(m[2]);
    const meta = troopByShortId[shortId];
    const enName = meta?.name || `兵种#${shortId}`;
    const cnName = TROOP_CN[enName] || TROOP_CN_BY_ID[shortId] || enName;
    const isSiege = Boolean(
      meta?.is_siege ||
        meta?.production_building === 'Workshop' ||
        /Wrecker|Blimp|Slammer|Barracks|Launcher|Flinger|Drill|Wagon/i.test(enName)
    );
    if (isSiege) {
      siegeMachines.push(cnName);
      continue;
    }
    if (meta?.is_super || meta?.super_troop || /^Super |^Sneaky /i.test(enName)) {
      hasSuperTroop = true;
    }
    const space = Number(meta?.housing_space || 0) * count;
    housingSpace += space;
    if (meta?.is_flying || AIR_KEYWORDS.some((k) => enName.includes(k))) {
      airSpace += space;
    }
    troops.push({ name: cnName, count, icon: `./assets/units/u_${shortId}.png` });
  }

  const spells = [];
  let spellSpace = 0;
  for (const part of sSection.split('-').filter(Boolean)) {
    const m = /^(\d+)x(\d+)$/.exec(part);
    if (!m) continue;
    const count = Number(m[1]);
    const shortId = Number(m[2]);
    const meta = spellByShortId[shortId];
    const enName = meta?.name || `法术#${shortId}`;
    const cnName = SPELL_CN[enName] || SPELL_CN_BY_ID[shortId] || enName;
    spellSpace += Number(meta?.housing_space || 1) * count;
    spells.push({ name: cnName, count, icon: `./assets/units/s_${shortId}.png` });
  }

  // 解析英雄与装备（如 h4p10e40_50-1p9e39_48）
  const requiredEquipments = new Set();
  const heroHints = [];
  for (const seg of hSection.split('-').filter(Boolean)) {
    const hMatch = /^(\d+)/.exec(seg);
    const eMatch = /e(\d+)(?:_(\d+))?/i.exec(seg);
    const heroName = hMatch ? HERO_SHORT_NAME[Number(hMatch[1])] || `英雄#${hMatch[1]}` : '';
    const eqNames = [];
    if (eMatch) {
      for (const eqRaw of [eMatch[1], eMatch[2]].filter(Boolean)) {
        const eqMeta = EQUIP_SHORT_MAP[Number(eqRaw)];
        if (eqMeta) {
          eqNames.push(eqMeta.name);
          if (eqMeta.key) requiredEquipments.add(eqMeta.key);
        }
      }
    }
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

  // 按数量/重要度保留前 6 项主要兵种展示，完整链接导入时游戏会导入全部兵种
  troops.sort((a, b) => b.count - a.count);

  return {
    troops: troops.slice(0, 7),
    spells: spells.slice(0, 5),
    siegeMachine: siegeMachines.slice(0, 2).join(' / ') || '自选攻城机器',
    housingSpace: housingSpace || 340,
    spellSpace: spellSpace || 11,
    style,
    requiredEquipments: Array.from(requiredEquipments),
    requiredConditions: hasSuperTroop ? ['super_troop'] : [],
    heroesHint: heroHints.join(' · ') || '点击链接直接导入完整英雄与装备配比'
  };
}

async function translateTitleToZh(titleEn) {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(titleEn)}`;
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) return titleEn;
    const data = await res.json();
    const out = Array.isArray(data?.[0]) ? data[0].map((s) => s?.[0] || '').join('') : '';
    return out ? polishCocChinese(out) : titleEn;
  } catch (err) {
    return titleEn;
  }
}

async function main() {
  // 1. 拉取 static_data.json 建立全兵种/法术短 ID 字典
  const staticRes = await fetch(STATIC_DATA_URL, { headers: { 'User-Agent': UA } });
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
  let oldMap = new Map();
  if (fs.existsSync(OUT_FILE)) {
    try {
      const prev = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
      for (const item of prev.items || []) oldMap.set(item.copyUrl, item);
    } catch (err) {
      // 忽略缓存错误
    }
  }

  const collected = [];
  const seenCopyUrls = new Set();

  for (const creator of CREATOR_FEEDS) {
    try {
      const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${creator.channelId}`, {
        headers: { 'User-Agent': UA }
      });
      if (!res.ok) continue;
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
          if (seenCopyUrls.has(fullUrl)) continue;
          seenCopyUrls.add(fullUrl);

          const decoded = decodeArmyParam(armyParam, staticLookup);
          if (decoded.troops.length === 0) continue;

          const cached = oldMap.get(fullUrl);
          const titleZhBase = cached?.title || (await translateTitleToZh(titleEn));
          const suffix = armyLinks.length > 1 && !cached ? `（方案 ${idx + 1}）` : '';

          collected.push({
            id: `live_army_${creator.name.toLowerCase().replace(/\s+/g, '')}_${publishDate}_${collected.length + 1}`,
            townHall,
            style: decoded.style,
            difficulty: decoded.requiredEquipments.length >= 3 ? '进阶' : '中等',
            title: `${titleZhBase}${suffix}`,
            summary: `${creator.name} 实测分享（${publishDate}）：一键导入完整兵种、法术、英雄与装备配置。`,
            housingSpace: decoded.housingSpace,
            spellSpace: decoded.spellSpace,
            requiredEquipments: decoded.requiredEquipments,
            requiredConditions: decoded.requiredConditions,
            alternativeTip: `原教学视频由 ${creator.name} 发布，点击下方「看视频教程」可查看详细下兵节奏。`,
            troops: decoded.troops,
            spells: decoded.spells,
            siegeMachine: decoded.siegeMachine,
            heroesHint: decoded.heroesHint,
            copyUrl: fullUrl,
            videoUrl,
            creator: creator.name,
            publishDate,
            source: 'live'
          });
        }
      }
    } catch (err) {
      console.warn(`[skip creator] ${creator.name}: ${err.message}`);
    }
  }

  collected.sort((a, b) => (b.publishDate || '').localeCompare(a.publishDate || ''));

  const output = {
    updatedAt: new Date().toISOString().slice(0, 10),
    source: 'iTzu / Judo Sloth / Blueprint CoC 官方实测配兵',
    count: collected.length,
    items: collected.slice(0, 24)
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Synced ${output.items.length} real pro CopyArmy compositions -> ${OUT_FILE}`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[sync-live-armies] failed:', err.message);
    process.exitCode = 1;
  });
}
