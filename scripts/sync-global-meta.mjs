#!/usr/bin/env node
/**
 * 云端自动同步《部落冲突》国际服全服大数据（运行于 GitHub Actions，零成本，不驻留个人 Mac）
 * 数据源（全部免鉴权公开 API）：
 * 1. War Report (/battle-stats, /armies/heroes, /armies/equipment) -> 六王装备双技能组合 & 战宠胜率榜、热门流派英雄变种
 * 2. ClashKing (/v2/stats/wars/hitrates) -> 全服各本部落战三星率 / 均星 / 均摧 / 均耗时基准线
 * 3. ClashKing (/v2/stats/cwl) -> 全服 CWL 联赛 22 个段位（15v15 & 30v30）大本阵容分布参照
 * 4. War Report (/locations/global/rankings/*) -> 全服传奇杯 Top 200 玩家、Top 200 部落与国家分布
 *
 * 输出：web/data/global-meta.json（单源失败时自动按块保留旧缓存，绝不覆盖清空）
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../web/data/global-meta.json');
const FETCH_TIMEOUT_MS = 14000;
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ENDPOINTS = {
  battleStats: 'https://api.warreport.app/battle-stats',
  armiesHeroes: 'https://api.warreport.app/armies/heroes',
  armiesEquipment: 'https://api.warreport.app/armies/equipment',
  warHitrates: 'https://api.clashk.ing/v2/stats/wars/hitrates',
  cwlStats: 'https://api.clashk.ing/v2/stats/cwl',
  topPlayers: 'https://api.warreport.app/locations/global/rankings/players',
  topClans: 'https://api.warreport.app/locations/global/rankings/clans',
  topCountries: 'https://api.warreport.app/locations/global/rankings/players/countries'
};

export const HERO_META_BY_ID = {
  0: { short: '蛮王', full: '野蛮人之王', en: 'Barbarian King' },
  1: { short: '女王', full: '弓箭女皇', en: 'Archer Queen' },
  2: { short: '咏王', full: '大守护者', en: 'Grand Warden' },
  4: { short: '闰土', full: '飞盾战神', en: 'Royal Champion' },
  6: { short: '亡灵王', full: '亡灵王子', en: 'Minion Prince' },
  7: { short: '龙爵', full: '飞龙公爵', en: 'Dragon Duke' }
};

export const HERO_DISPLAY_ORDER = [2, 0, 1, 7, 6, 4];

export const EQUIP_META_BY_ID = {
  0: { name: '野蛮人人偶', rarity: 'common' },
  1: { name: '狂暴药水瓶', rarity: 'common' },
  2: { name: '弓箭手人偶', rarity: 'common' },
  3: { name: '隐身药水瓶', rarity: 'common' },
  4: { name: '永恒书卷', rarity: 'common' },
  5: { name: '生命宝石', rarity: 'common' },
  6: { name: '追踪飞盾', rarity: 'common' },
  7: { name: '皇家宝石', rarity: 'common' },
  8: { name: '地震靴', rarity: 'common' },
  9: { name: '野猪骑士人偶', rarity: 'common' },
  10: { key: 'giant_gauntlet', name: '巨型手套', rarity: 'epic' },
  11: { name: '嗜血胡须', rarity: 'common' },
  12: { name: '急速瓶', rarity: 'common' },
  13: { key: 'rocket_spear', name: '火箭长矛', rarity: 'epic' },
  14: { key: 'spiky_ball', name: '尖刺足球', rarity: 'epic' },
  15: { key: 'frozen_arrow', name: '冰冻之箭', rarity: 'epic' },
  16: { name: '巨石箭', rarity: 'common' },
  17: { name: '巨箭', rarity: 'common' },
  19: { key: 'heroic_torch', name: '英雄火炬', rarity: 'epic' },
  20: { name: '天使人偶', rarity: 'common' },
  22: { key: 'fireball', name: '火球', rarity: 'epic' },
  24: { name: '狂暴宝石', rarity: 'common' },
  32: { key: 'snake_bracelet', name: '蛇形手环', rarity: 'epic' },
  34: { name: '治疗书', rarity: 'common' },
  35: { key: 'dark_crown', name: '暗黑皇冠', rarity: 'epic' },
  39: { key: 'magic_mirror', name: '魔镜', rarity: 'epic' },
  40: { key: 'electro_boots', name: '电靴', rarity: 'epic' },
  41: { key: 'lavaloon_puppet', name: '熔岩气球人偶', rarity: 'epic' },
  42: { name: '跟班人偶', rarity: 'common' },
  43: { name: '暗黑宝珠', rarity: 'common' },
  44: { name: '金属裤', rarity: 'common' },
  47: { name: '高贵铁拳', rarity: 'common' },
  48: { key: 'action_figure', name: '动作人偶', rarity: 'epic' },
  49: { key: 'meteor_staff', name: '流星法杖', rarity: 'epic' },
  50: { key: 'frost_flake', name: '冰霜薄片', rarity: 'epic' },
  51: { key: 'stick_horse', name: '木马', rarity: 'epic' },
  52: { name: '火焰之心', rarity: 'common' },
  53: { key: 'rocket_backpack', name: '火箭背包', rarity: 'epic' },
  56: { name: '震荡冲击波', rarity: 'common' },
  57: { name: '烈焰喷射器', rarity: 'common' },
  59: { name: '雷电獠牙', rarity: 'common' },
  60: { key: 'revenge_deck', name: '复仇牌组', rarity: 'epic' },
  61: { name: '传送吊坠', rarity: 'common' },
  63: { key: 'blizzard_axe', name: '暴风雪战斧', rarity: 'legendary' }
};

export const PET_META_BY_ID = {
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

export const CWL_LEAGUE_BY_ID = {
  48000001: { nameEn: 'Bronze League III', nameZh: '青铜三' },
  48000002: { nameEn: 'Bronze League II', nameZh: '青铜二' },
  48000003: { nameEn: 'Bronze League I', nameZh: '青铜一' },
  48000004: { nameEn: 'Silver League III', nameZh: '白银三' },
  48000005: { nameEn: 'Silver League II', nameZh: '白银二' },
  48000006: { nameEn: 'Silver League I', nameZh: '白银一' },
  48000007: { nameEn: 'Gold League III', nameZh: '黄金三' },
  48000008: { nameEn: 'Gold League II', nameZh: '黄金二' },
  48000009: { nameEn: 'Gold League I', nameZh: '黄金一' },
  48000010: { nameEn: 'Crystal League III', nameZh: '水晶三' },
  48000011: { nameEn: 'Crystal League II', nameZh: '水晶二' },
  48000012: { nameEn: 'Crystal League I', nameZh: '水晶一' },
  48000013: { nameEn: 'Master League III', nameZh: '大师三' },
  48000014: { nameEn: 'Master League II', nameZh: '大师二' },
  48000015: { nameEn: 'Master League I', nameZh: '大师一' },
  48000016: { nameEn: 'Champion League III', nameZh: '冠军三' },
  48000017: { nameEn: 'Champion League II', nameZh: '冠军二' },
  48000018: { nameEn: 'Champion League I', nameZh: '冠军一' },
  48000019: { nameEn: 'Titan League III', nameZh: '泰坦三' },
  48000020: { nameEn: 'Titan League II', nameZh: '泰坦二' },
  48000021: { nameEn: 'Titan League I', nameZh: '泰坦一' },
  48000022: { nameEn: 'Legend League', nameZh: '传奇联赛' }
};

const COUNTRY_CN_MAP = {
  CN: '中国',
  TW: '中国台湾',
  HK: '中国香港',
  US: '美国',
  JP: '日本',
  KR: '韩国',
  ID: '印度尼西亚',
  IN: '印度',
  DE: '德国',
  FR: '法国',
  GB: '英国',
  SA: '沙特阿拉伯',
  IR: '伊朗',
  IQ: '伊拉克',
  EG: '埃及',
  TR: '土耳其',
  BR: '巴西',
  MX: '墨西哥',
  CA: '加拿大',
  AU: '澳大利亚',
  RU: '俄罗斯',
  ES: '西班牙',
  IT: '意大利',
  NL: '荷兰',
  PL: '波兰',
  VN: '越南',
  TH: '泰国',
  MY: '马来西亚',
  PH: '菲律宾',
  SG: '新加坡',
  BD: '孟加拉国',
  PK: '巴基斯坦',
  KW: '科威特',
  AE: '阿联酋',
  JO: '约旦',
  MA: '摩洛哥',
  DZ: '阿尔及利亚',
  UA: '乌克兰',
  SE: '瑞典',
  FI: '芬兰',
  AR: '阿根廷',
  CO: '哥伦比亚',
  CL: '智利',
  PE: '秘鲁'
};

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function resolveHeroId(hero) {
  if (hero && Number.isFinite(Number(hero.id))) {
    return Number(hero.id);
  }
  const en = String(hero?.name || hero?.heroName || '').trim().toLowerCase();
  for (const [idStr, meta] of Object.entries(HERO_META_BY_ID)) {
    if (meta.en.toLowerCase() === en) return Number(idStr);
  }
  return -1;
}

function calcRates(attacks, starsArr, totalDest) {
  const safeAttacks = Math.max(0, Number(attacks) || 0);
  if (safeAttacks <= 0) {
    return { threeStarRate: 0, avgStars: 0, avgDestruction: 0 };
  }
  const s0 = Number(starsArr?.[0]) || 0;
  const s1 = Number(starsArr?.[1]) || 0;
  const s2 = Number(starsArr?.[2]) || 0;
  const s3 = Number(starsArr?.[3]) || 0;
  const totalStars = s1 + s2 * 2 + s3 * 3;
  const denom = Math.max(safeAttacks, s0 + s1 + s2 + s3);
  return {
    threeStarRate: round1((s3 / denom) * 100),
    avgStars: round2(totalStars / denom),
    avgDestruction: round1((Number(totalDest) || 0) / safeAttacks)
  };
}

function mapEquipEntry(raw) {
  const id = Number(raw?.id);
  const meta = Number.isFinite(id) ? EQUIP_META_BY_ID[id] : null;
  const nameEn = String(raw?.name || '').trim();
  const name = meta?.name || nameEn || (Number.isFinite(id) ? `装备#${id}` : '未知装备');
  return {
    id: Number.isFinite(id) ? id : -1,
    name,
    nameEn,
    rarity: meta?.rarity || 'unknown',
    key: meta?.key || null,
    icon: Number.isFinite(id) && id >= 0 ? `./assets/equipment/e_${id}.png` : ''
  };
}

function mapPetEntry(raw) {
  const id = Number(raw?.id);
  const name =
    (Number.isFinite(id) && PET_META_BY_ID[id]) ||
    String(raw?.name || (Number.isFinite(id) ? `战宠#${id}` : '战宠')).trim();
  return {
    id: Number.isFinite(id) ? id : -1,
    name,
    icon: Number.isFinite(id) && id >= 0 ? `./assets/pets/p_${id}.png` : ''
  };
}

export function normalizeArmyMatchKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, ' ')
    .trim();
}

/**
 * 聚合 War Report /battle-stats + /armies/heroes 为六王装备组合与战宠胜率榜
 */
export function buildEquipmentMeta(battleStats, armiesHeroes = []) {
  if (!battleStats || typeof battleStats !== 'object' || !Array.isArray(battleStats.armies) || battleStats.armies.length === 0) {
    return null;
  }

  const totalAttacks = Math.max(0, Number(battleStats.totalAttacks) || 0);
  const totalPlayers = Math.max(0, Number(battleStats.totalPlayers) || 0);
  const overall = calcRates(totalAttacks, battleStats.stars, battleStats.totalDestruction);

  const popularHeroPctById = new Map();
  if (Array.isArray(armiesHeroes)) {
    for (const h of armiesHeroes) {
      const hid = resolveHeroId(h);
      if (hid >= 0 && Number.isFinite(Number(h?.percentage))) {
        popularHeroPctById.set(hid, round1(Number(h.percentage)));
      }
    }
  }

  const heroMap = new Map();
  const armyVariants = {};

  for (const army of battleStats.armies) {
    const armyAttacks = Math.max(0, Number(army?.usageCount) || 0);
    const armyKey = normalizeArmyMatchKey(army?.name);
    const variantHeroes = [];

    for (const h of army?.heroes || []) {
      const heroId = resolveHeroId(h);
      if (heroId < 0) continue;
      const meta = HERO_META_BY_ID[heroId] || {
        short: String(h.name || `英雄#${heroId}`),
        full: String(h.name || `英雄#${heroId}`),
        en: String(h.name || '')
      };

      let acc = heroMap.get(heroId);
      if (!acc) {
        acc = {
          heroId,
          heroName: meta.short,
          heroFullName: meta.full,
          heroIcon: `./assets/heroes/h_${heroId}.png`,
          attacks: 0,
          stars: [0, 0, 0, 0],
          totalDest: 0,
          combos: new Map(),
          pets: new Map()
        };
        heroMap.set(heroId, acc);
      }

      const hAttacks = Math.max(0, Number(h.usageCount) || 0);
      acc.attacks += hAttacks;
      acc.totalDest += Number(h.totalDestruction) || 0;
      for (let i = 0; i < 4; i++) acc.stars[i] += Number(h.stars?.[i]) || 0;

      const localCombos = [];
      for (const s of h.equipmentSets || []) {
        const eqs = Array.isArray(s.equipments) ? s.equipments.map(mapEquipEntry) : [];
        if (eqs.length === 0) continue;
        eqs.sort((a, b) => a.id - b.id);
        const comboKey = eqs.map((e) => e.id).join('+');
        const cAttacks = Math.max(0, Number(s.usageCount) || 0);
        const cPlayers = Math.max(0, Number(s.playerCount) || 0);
        const cDest = Number(s.totalDestruction) || 0;
        const cStars = Array.isArray(s.stars) ? s.stars : [0, 0, 0, 0];

        let cAcc = acc.combos.get(comboKey);
        if (!cAcc) {
          cAcc = {
            ids: eqs.map((e) => e.id),
            equipments: eqs,
            attacks: 0,
            playerCount: 0,
            stars: [0, 0, 0, 0],
            totalDest: 0
          };
          acc.combos.set(comboKey, cAcc);
        }
        cAcc.attacks += cAttacks;
        cAcc.playerCount += cPlayers;
        cAcc.totalDest += cDest;
        for (let i = 0; i < 4; i++) cAcc.stars[i] += Number(cStars[i]) || 0;

        if (cAttacks >= 20) {
          const rates = calcRates(cAttacks, cStars, cDest);
          localCombos.push({
            equipments: eqs.map((e) => ({ id: e.id, name: e.name, key: e.key, icon: e.icon })),
            attacks: cAttacks,
            usageRate: hAttacks > 0 ? round1((cAttacks / hAttacks) * 100) : 0,
            threeStarRate: rates.threeStarRate
          });
        }
      }

      const localPets = [];
      for (const p of h.pets || []) {
        const pInfo = mapPetEntry(p);
        if (pInfo.id < 0) continue;
        const pAttacks = Math.max(0, Number(p.usageCount) || 0);
        const pPlayers = Math.max(0, Number(p.playerCount) || 0);
        const pDest = Number(p.totalDestruction) || 0;
        const pStars = Array.isArray(p.stars) ? p.stars : [0, 0, 0, 0];

        let pAcc = acc.pets.get(pInfo.id);
        if (!pAcc) {
          pAcc = {
            ...pInfo,
            attacks: 0,
            playerCount: 0,
            stars: [0, 0, 0, 0],
            totalDest: 0
          };
          acc.pets.set(pInfo.id, pAcc);
        }
        pAcc.attacks += pAttacks;
        pAcc.playerCount += pPlayers;
        pAcc.totalDest += pDest;
        for (let i = 0; i < 4; i++) pAcc.stars[i] += Number(pStars[i]) || 0;

        if (pAttacks >= 20) {
          const rates = calcRates(pAttacks, pStars, pDest);
          localPets.push({
            id: pInfo.id,
            name: pInfo.name,
            icon: pInfo.icon,
            attacks: pAttacks,
            usageRate: hAttacks > 0 ? round1((pAttacks / hAttacks) * 100) : 0,
            threeStarRate: rates.threeStarRate
          });
        }
      }

      // 为主流配兵（>= 150 场）收集该英雄 Top 2 装备变种 + Top 2 战宠
      if (armyAttacks >= 150 && hAttacks >= 50 && localCombos.length > 0) {
        localCombos.sort((a, b) => b.attacks - a.attacks);
        localPets.sort((a, b) => b.attacks - a.attacks);
        variantHeroes.push({
          heroId,
          heroName: meta.short,
          heroIcon: `./assets/heroes/h_${heroId}.png`,
          usageRate: armyAttacks > 0 ? round1((hAttacks / armyAttacks) * 100) : 0,
          topCombos: localCombos.slice(0, 2),
          topPets: localPets.slice(0, 2)
        });
      }
    }

    if (armyKey && armyAttacks >= 150 && variantHeroes.length > 0) {
      variantHeroes.sort((a, b) => b.usageRate - a.usageRate);
      const aRates = calcRates(armyAttacks, army.stars, army.totalDestruction);
      const existing = armyVariants[armyKey];
      if (!existing || armyAttacks > existing.attacks) {
        armyVariants[armyKey] = {
          nameEn: String(army.name || '').trim(),
          attacks: armyAttacks,
          threeStarRate: aRates.threeStarRate,
          avgStars: aRates.avgStars,
          avgDestruction: aRates.avgDestruction,
          heroes: variantHeroes.slice(0, 4)
        };
      }
    }
  }

  const heroes = [...heroMap.values()]
    .sort((a, b) => {
      const ia = HERO_DISPLAY_ORDER.indexOf(a.heroId);
      const ib = HERO_DISPLAY_ORDER.indexOf(b.heroId);
      if (ia !== -1 && ib !== -1) return ia - ib;
      return b.attacks - a.attacks;
    })
    .map((h) => {
      const hRates = calcRates(h.attacks, h.stars, h.totalDest);
      const allCombos = [...h.combos.values()].sort((a, b) => b.attacks - a.attacks);
      const minComboSamples = allCombos.filter((c) => c.attacks >= 20).length >= 4 ? 20 : 5;
      const combos = allCombos
        .filter((c) => c.attacks >= minComboSamples)
        .slice(0, 12)
        .map((c) => {
          const r = calcRates(c.attacks, c.stars, c.totalDest);
          return {
            ids: c.ids,
            equipments: c.equipments,
            attacks: c.attacks,
            playerCount: c.playerCount,
            usageRate: h.attacks > 0 ? round1((c.attacks / h.attacks) * 100) : 0,
            rawUsageRate: h.attacks > 0 ? Math.round((c.attacks / h.attacks) * 10000) / 100 : 0,
            threeStarRate: r.threeStarRate,
            avgStars: r.avgStars,
            avgDestruction: r.avgDestruction
          };
        });

      const pets = [...h.pets.values()]
        .filter((p) => p.attacks >= 10)
        .sort((a, b) => b.attacks - a.attacks)
        .slice(0, 8)
        .map((p) => {
          const r = calcRates(p.attacks, p.stars, p.totalDest);
          return {
            id: p.id,
            name: p.name,
            icon: p.icon,
            attacks: p.attacks,
            playerCount: p.playerCount,
            usageRate: h.attacks > 0 ? round1((p.attacks / h.attacks) * 100) : 0,
            threeStarRate: r.threeStarRate,
            avgStars: r.avgStars,
            avgDestruction: r.avgDestruction
          };
        });

      return {
        heroId: h.heroId,
        heroName: h.heroName,
        heroFullName: h.heroFullName,
        heroIcon: h.heroIcon,
        totalAttacks: h.attacks,
        usageRate: totalAttacks > 0 ? round1((h.attacks / totalAttacks) * 100) : 0,
        popularArmyUsageRate: popularHeroPctById.get(h.heroId) ?? null,
        threeStarRate: hRates.threeStarRate,
        avgStars: hRates.avgStars,
        avgDestruction: hRates.avgDestruction,
        combos,
        pets
      };
    });

  if (heroes.length === 0 || totalAttacks <= 0) {
    return null;
  }

  // 只保留 Top 18 主流流派变种，控制 JSON 体积
  const trimmedVariants = Object.fromEntries(
    Object.entries(armyVariants)
      .sort((a, b) => b[1].attacks - a[1].attacks)
      .slice(0, 18)
  );

  return {
    source: 'War Report',
    date: String(battleStats.date || '').trim(),
    totalAttacks,
    totalPlayers,
    overallThreeStarRate: overall.threeStarRate,
    overallAvgStars: overall.avgStars,
    overallAvgDestruction: overall.avgDestruction,
    heroes,
    armyVariants: trimmedVariants
  };
}

function parseStrictNumber(val) {
  if (val === null || val === undefined || typeof val === 'boolean' || typeof val === 'object') {
    return NaN;
  }
  if (typeof val === 'string' && val.trim() === '') return NaN;
  const n = Number(val);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * 整理 ClashKing /v2/stats/wars/hitrates 为各本全服部落战三星率基准线
 */
export function buildWarBenchmarks(raw) {
  const items = Array.isArray(raw?.items) ? raw.items : [];
  if (items.length === 0) return null;

  // 选取最新期（period 按 YYYY-MM-DD 降序取最大）
  const periods = [...new Set(items.map((x) => String(x?.period || '')).filter(Boolean))].sort();
  const latestPeriod = periods[periods.length - 1] || '';
  if (!latestPeriod) return null;

  const byTownHall = {};
  for (const row of items) {
    if (String(row?.period || '') !== latestPeriod) continue;
    const th = parseStrictNumber(row?.townHall);
    const attacks = parseStrictNumber(row?.attacks);
    if (!Number.isInteger(th) || th < 9 || th > 25 || !Number.isFinite(attacks) || attacks <= 0) continue;
    if (!Array.isArray(row.stars)) continue;
    const s3Entry = row.stars.find((s) => parseStrictNumber(s?.stars) === 3);
    const s3 = s3Entry ? parseStrictNumber(s3Entry.count) : NaN;
    if (!Number.isFinite(s3) || s3 < 0 || s3 > attacks) continue;
    byTownHall[String(th)] = {
      townHall: th,
      attacks,
      threeStarRate: round1((s3 / attacks) * 100),
      avgStars: round2(Number(row.averageStars) || 0),
      avgDestruction: round1(Number(row.averageDestruction) || 0),
      avgDurationSec: Math.round(Number(row.averageDuration) || 0)
    };
  }

  if (Object.keys(byTownHall).length === 0) return null;
  return {
    source: 'ClashKing',
    period: latestPeriod,
    byTownHall
  };
}

/**
 * 整理 ClashKing /v2/stats/cwl 为 22 段位（15v15 / 30v30）大本分布基准
 */
export function buildCwlBenchmarks(raw) {
  const items = Array.isArray(raw?.items) ? raw.items : [];
  if (items.length === 0) return null;

  let maxObservedTh = 0;
  const leagues = [];

  for (const item of items) {
    const leagueId = Number(item?.leagueId);
    const warSize = Number(item?.warSize);
    const dist = Array.isArray(item?.townHallDistribution) ? item.townHallDistribution : [];
    const totalReg = dist.reduce((s, d) => s + Math.max(0, Number(d?.count) || 0), 0);
    if (!Number.isFinite(leagueId) || (warSize !== 15 && warSize !== 30) || totalReg <= 0) continue;

    const meta = CWL_LEAGUE_BY_ID[leagueId] || {
      nameEn: `League ${leagueId}`,
      nameZh: `联赛 #${leagueId}`
    };

    const sortedDist = dist
      .map((d) => ({ th: Number(d?.level), count: Math.max(0, Number(d?.count) || 0) }))
      .filter((d) => Number.isInteger(d.th) && d.th >= 1 && d.count > 0)
      .sort((a, b) => b.th - a.th);

    if (sortedDist[0] && sortedDist[0].th > maxObservedTh) {
      maxObservedTh = sortedDist[0].th;
    }

    const weightedThSum = sortedDist.reduce((s, d) => s + d.th * d.count, 0);
    const avgTownHall = round2(weightedThSum / totalReg);

    const avgLineup = sortedDist.slice(0, 6).map((d) => {
      const share = d.count / totalReg;
      return {
        th: d.th,
        sharePct: round1(share * 100),
        avgCount: round1(share * warSize)
      };
    });

    leagues.push({
      leagueId,
      nameEn: meta.nameEn,
      nameZh: meta.nameZh,
      warSize,
      clanCount: Math.max(0, Number(item.clanCount) || 0),
      registeredPlayerCount: totalReg,
      avgTownHall,
      avgLineup
    });
  }

  if (leagues.length === 0) return null;
  leagues.sort((a, b) => b.leagueId - a.leagueId || a.warSize - b.warSize);

  return {
    source: 'ClashKing',
    season: String(raw.season || '').trim(),
    clanCount: Math.max(0, Number(raw.clanCount) || 0),
    registeredPlayerCount: Math.max(0, Number(raw.registeredPlayerCount) || 0),
    maxObservedTh,
    leagues
  };
}

/**
 * 整理 War Report 全球传奇杯 Top 200 玩家、Top 200 部落与国家分布
 */
export function buildLegendLeaderboard(playersRaw, clansRaw, countriesRaw) {
  const players = (Array.isArray(playersRaw) ? playersRaw : [])
    .slice(0, 200)
    .map((p, idx) => ({
      rank: Number(p?.rank) || idx + 1,
      previousRank: Number(p?.previousRank) || 0,
      tag: String(p?.tag || '').trim().toUpperCase(),
      name: String(p?.name || '未知玩家').trim(),
      trophies: Math.max(0, Number(p?.trophies) || 0),
      attackWins: Math.max(0, Number(p?.attackWins) || 0),
      defenseWins: Math.max(0, Number(p?.defenseWins) || 0),
      clanName: String(p?.clan?.name || '').trim(),
      clanTag: String(p?.clan?.tag || '').trim().toUpperCase()
    }))
    .filter((p) => p.tag && p.trophies > 0);

  const clans = (Array.isArray(clansRaw) ? clansRaw : [])
    .slice(0, 200)
    .map((c, idx) => {
      const code = String(c?.location?.countryCode || '').trim().toUpperCase();
      const nameEn = String(c?.location?.name || '').trim();
      return {
        rank: Number(c?.rank) || idx + 1,
        previousRank: Number(c?.previousRank) || 0,
        tag: String(c?.tag || '').trim().toUpperCase(),
        name: String(c?.name || '未知部落').trim(),
        clanPoints: Math.max(0, Number(c?.clanPoints) || 0),
        clanLevel: Math.max(0, Number(c?.clanLevel) || 0),
        members: Math.max(0, Number(c?.members) || 0),
        countryCode: code,
        countryName: COUNTRY_CN_MAP[code] || nameEn || '国际'
      };
    })
    .filter((c) => c.tag && c.clanPoints > 0);

  const countries = (Array.isArray(countriesRaw) ? countriesRaw : [])
    .slice(0, 24)
    .map((c) => {
      const code = String(c?.location?.countryCode || '').trim().toUpperCase();
      const nameEn = String(c?.location?.name || '').trim();
      return {
        code,
        nameEn,
        nameZh: COUNTRY_CN_MAP[code] || nameEn || code || '其他',
        count: Math.max(0, Number(c?.count) || 0)
      };
    })
    .filter((c) => c.count > 0);

  if (players.length === 0 && clans.length === 0 && countries.length === 0) return null;

  return {
    source: 'War Report',
    players,
    clans,
    countries
  };
}

/**
 * 按块兜底合并：某个上游短暂波动时保留旧缓存里的对应块（含传奇榜内部 3 个子源独立保底），绝不清空既有数据；
 * 若本轮所有源均失败，保留旧 updatedAt。
 */
export function mergeGlobalMetaWithFallback(prev, next, nowIso = new Date().toISOString()) {
  const safePrev = prev && typeof prev === 'object' ? prev : {};
  const safeNext = next && typeof next === 'object' ? next : {};

  const prevLb = safePrev.legendLeaderboard && typeof safePrev.legendLeaderboard === 'object' ? safePrev.legendLeaderboard : null;
  const nextLb = safeNext.legendLeaderboard && typeof safeNext.legendLeaderboard === 'object' ? safeNext.legendLeaderboard : null;

  const mergedPlayers =
    Array.isArray(nextLb?.players) && nextLb.players.length > 0
      ? nextLb.players
      : Array.isArray(prevLb?.players)
        ? prevLb.players
        : [];
  const mergedClans =
    Array.isArray(nextLb?.clans) && nextLb.clans.length > 0
      ? nextLb.clans
      : Array.isArray(prevLb?.clans)
        ? prevLb.clans
        : [];
  const mergedCountries =
    Array.isArray(nextLb?.countries) && nextLb.countries.length > 0
      ? nextLb.countries
      : Array.isArray(prevLb?.countries)
        ? prevLb.countries
        : [];

  const mergedLegendLeaderboard =
    mergedPlayers.length > 0 || mergedClans.length > 0 || mergedCountries.length > 0
      ? {
          source: String(nextLb?.source || prevLb?.source || 'War Report'),
          players: mergedPlayers,
          clans: mergedClans,
          countries: mergedCountries
        }
      : null;

  const hasAnyFresh = Boolean(
    safeNext.equipmentMeta ||
      safeNext.warBenchmarks ||
      safeNext.cwlBenchmarks ||
      (Array.isArray(nextLb?.players) && nextLb.players.length > 0) ||
      (Array.isArray(nextLb?.clans) && nextLb.clans.length > 0) ||
      (Array.isArray(nextLb?.countries) && nextLb.countries.length > 0)
  );

  return {
    updatedAt: hasAnyFresh ? nowIso : String(safePrev.updatedAt || nowIso),
    equipmentMeta: safeNext.equipmentMeta || safePrev.equipmentMeta || null,
    warBenchmarks: safeNext.warBenchmarks || safePrev.warBenchmarks || null,
    cwlBenchmarks: safeNext.cwlBenchmarks || safePrev.cwlBenchmarks || null,
    legendLeaderboard: mergedLegendLeaderboard
  };
}

async function fetchJsonSafe(label, url) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });
    if (!res.ok) {
      console.warn(`[sync-global-meta] ${label} HTTP ${res.status}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.warn(`[sync-global-meta] ${label} failed: ${err?.message || err}`);
    return null;
  }
}

async function main() {
  let prev = null;
  if (fs.existsSync(OUT_FILE)) {
    try {
      prev = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
    } catch {
      prev = null;
    }
  }

  console.log('[sync-global-meta] Fetching global meta endpoints in parallel...');
  const [
    battleStats,
    armiesHeroes,
    warHitrates,
    cwlStats,
    topPlayers,
    topClans,
    topCountries
  ] = await Promise.all([
    fetchJsonSafe('WarReport /battle-stats', ENDPOINTS.battleStats),
    fetchJsonSafe('WarReport /armies/heroes', ENDPOINTS.armiesHeroes),
    fetchJsonSafe('ClashKing /v2/stats/wars/hitrates', ENDPOINTS.warHitrates),
    fetchJsonSafe('ClashKing /v2/stats/cwl', ENDPOINTS.cwlStats),
    fetchJsonSafe('WarReport /rankings/players', ENDPOINTS.topPlayers),
    fetchJsonSafe('WarReport /rankings/clans', ENDPOINTS.topClans),
    fetchJsonSafe('WarReport /rankings/players/countries', ENDPOINTS.topCountries)
  ]);

  const safeBuild = (label, fn) => {
    try {
      return fn();
    } catch (err) {
      console.warn(`[sync-global-meta] ${label} parse error: ${err?.message || err}`);
      return null;
    }
  };

  const next = {
    equipmentMeta: safeBuild('equipmentMeta', () => buildEquipmentMeta(battleStats, armiesHeroes)),
    warBenchmarks: safeBuild('warBenchmarks', () => buildWarBenchmarks(warHitrates)),
    cwlBenchmarks: safeBuild('cwlBenchmarks', () => buildCwlBenchmarks(cwlStats)),
    legendLeaderboard: safeBuild('legendLeaderboard', () => buildLegendLeaderboard(topPlayers, topClans, topCountries))
  };

  const merged = mergeGlobalMetaWithFallback(prev, next);
  if (!merged.equipmentMeta && !merged.warBenchmarks && !merged.cwlBenchmarks && !merged.legendLeaderboard) {
    console.error('[sync-global-meta] All sources failed and no cache available; skipping write.');
    process.exitCode = 1;
    return;
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(merged, null, 2) + '\n', 'utf8');

  const sizeKb = (Buffer.byteLength(JSON.stringify(merged)) / 1024).toFixed(1);
  console.log(
    `[sync-global-meta] Wrote ${OUT_FILE} (${sizeKb} KB): ` +
      `heroes=${merged.equipmentMeta?.heroes?.length || 0}, ` +
      `variants=${Object.keys(merged.equipmentMeta?.armyVariants || {}).length}, ` +
      `warTHs=${Object.keys(merged.warBenchmarks?.byTownHall || {}).length}, ` +
      `cwlLeagues=${merged.cwlBenchmarks?.leagues?.length || 0}, ` +
      `topPlayers=${merged.legendLeaderboard?.players?.length || 0}, ` +
      `topClans=${merged.legendLeaderboard?.clans?.length || 0}`
  );
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[sync-global-meta] Fatal:', err);
    process.exitCode = 1;
  });
}
