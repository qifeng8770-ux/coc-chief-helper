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
  Barbarian: '野蛮人',
  Archer: '弓箭手',
  Giant: '巨人',
  Goblin: '哥布林',
  'Wall Breaker': '炸弹人',
  Balloon: '气球兵',
  Wizard: '法师',
  Healer: '天使',
  Dragon: '飞龙',
  'P.E.K.K.A': '皮卡超人',
  Minion: '亡灵',
  'Hog Rider': '野猪骑士',
  Valkyrie: '瓦基丽武神',
  Golem: '戈仑石人',
  Witch: '女巫',
  'Lava Hound': '熔岩猎犬',
  Bowler: '巨石投手',
  'Baby Dragon': '飞龙宝宝',
  Miner: '掘地矿工',
  'Electro Dragon': '雷电飞龙',
  Yeti: '雪怪',
  'Ice Golem': '冰人',
  'Dragon Rider': '龙骑士',
  'Electro Titan': '雷电泰坦',
  'Apprentice Warden': '学徒守护者',
  'Root Rider': '根蔓骑士',
  Druid: '德鲁伊',
  Thrower: '投矛手',
  Furnace: '熔炉',
  Headhunter: '猎头英雄',
  'Sneaky Goblin': '隐秘哥布林',
  'Super Barbarian': '超级野蛮人',
  'Super Archer': '超级弓箭手',
  'Super Wall Breaker': '超级炸弹人',
  'Super Witch': '超级女巫',
  'Super Bowler': '超级巨石投手',
  'Super Dragon': '超级飞龙',
  'Super Yeti': '超级雪怪',
  'Super Minion': '超级亡灵',
  'Super Miner': '超级矿工',
  'Super Valkyrie': '超级武神',
  'Super Hog Rider': '超级野猪',
  'Super Wizard': '超级法师',
  'Super Giant': '超级巨人',
  'Rocket Balloon': '火箭气球',
  'Inferno Dragon': '地狱飞龙',
  'Ice Hound': '寒冰猎犬',
  'Meteor Golem': '流星石人',
  'Barch Squad': '蛮弓军团',
  'Miner Squad': '矿工军团',
  'Healer Squad': '天使军团',
  'Balloon Squad': '气球军团',
  'Dragon Squad': '飞龙军团',
  'Hog Squad': '野猪军团',
  'Wizard Squad': '法师军团',
  'Wall Wrecker': '攻城战车',
  'Battle Blimp': '攻城飞艇',
  'Stone Slammer': '攻城大气球',
  'Siege Barracks': '攻城训练营',
  'Log Launcher': '攻城滚木车',
  'Flame Flinger': '烈焰战车',
  'Battle Drill': '攻城钻机',
  'Troop Launcher': '部队发射器'
};

const SPELL_CN = {
  'Lightning Spell': '闪电法术',
  'Healing Spell': '治疗法术',
  'Rage Spell': '狂暴法术',
  'Jump Spell': '弹跳法术',
  'Freeze Spell': '冰冻法术',
  'Poison Spell': '毒药法术',
  'Earthquake Spell': '地震法术',
  'Haste Spell': '急速法术',
  'Clone Spell': '镜像法术',
  'Skeleton Spell': '骷髅法术',
  'Bat Spell': '蝙蝠法术',
  'Invisibility Spell': '隐身法术',
  'Recall Spell': '召回法术',
  'Overgrowth Spell': '根蔓覆地法术',
  'Revive Spell': '复活法术',
  'Ice Block Spell': '冰块法术',
  'Totem Spell': '图腾法术',
  'Angry Spell': '狂怒法术',
  'Heroic Spell': '英勇法术'
};

const AIR_KEYWORDS = ['Dragon', 'Balloon', 'Lava Hound', 'Minion', 'Dragon Rider', 'Electro Dragon', 'Super Dragon', 'Super Minion'];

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
    const cnName = TROOP_CN[enName] || enName;
    const isSiege = Boolean(meta?.is_siege || /Wrecker|Blimp|Slammer|Barracks|Launcher|Flinger|Drill/i.test(enName));
    if (isSiege) {
      siegeMachines.push(cnName);
      continue;
    }
    if (meta?.is_super || /^Super |^Sneaky /i.test(enName)) {
      hasSuperTroop = true;
    }
    const space = Number(meta?.housing_space || 0) * count;
    housingSpace += space;
    if (AIR_KEYWORDS.some((k) => enName.includes(k))) {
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
    const cnName = SPELL_CN[enName] || enName;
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
    if (t.village === 'home' || t._id >= 4000000) {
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
