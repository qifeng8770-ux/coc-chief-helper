#!/usr/bin/env node
/**
 * 云端同步《部落冲突》最新游戏数值表 + 兵种增强/削弱自动监测（运行于 GitHub Actions，不驻留个人 Mac）
 * 数据源：https://assets.clashk.ing/static_data.json
 * 自动同步并比对：
 * 1. 闪电法术各等级伤害 & 核心防御建筑血量（闪震计算器次日自动生效）
 * 2. 全部英雄装备 ID -> 名称/英雄/稀有度/满级映射（新出装备自动识别）
 * 3. 家乡全兵种满级 DPS / 血量快照对比 -> 自动生成 troopBalanceMap（↑增强 / ↓削弱），配兵库自动挂徽章
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../web/data/game-stats.json');
const STATIC_DATA_URL = 'https://assets.clashk.ing/static_data.json';

const TRACKED_DEFENSES = [
  { id: 'air_defense', gameId: 1000012, name: '防空火箭', minLv: 10 },
  { id: 'inferno', gameId: 1000027, name: '地狱之塔', minLv: 6 },
  { id: 'scattershot', gameId: 1000067, name: '投石炮', minLv: 1 },
  { id: 'firespitter', gameId: 1000089, name: '炎狱喷火器', minLv: 1 },
  { id: 'super_wizard_tower', gameId: 1000102, name: '超级法师塔', minLv: 1 },
  { id: 'revenge_tower', gameId: 1000086, name: '复仇之塔', minLv: 1 },
  { id: 'spiky_tower', gameId: 1000107, name: '尖刺之塔', minLv: 1 },
  { id: 'firecracker_tower', gameId: 1000108, name: '爆竹之塔', minLv: 1 },
  { id: 'monolith', gameId: 1000077, name: '巨石碑', minLv: 1 },
  { id: 'xbow', gameId: 1000021, name: 'X 连弩', minLv: 8 },
  { id: 'air_sweeper', gameId: 1000028, name: '空气炮', minLv: 4 }
];

// 常用家乡兵种英文名 -> 配兵库中文名映射
const TROOP_EN_TO_CN = {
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
  'Dragon Rider': '龙骑士',
  'Electro Titan': '雷电泰坦',
  'Root Rider': '根蔓骑士',
  Thrower: '投矛手',
  Druid: '德鲁伊',
  Furnace: '熔炉',
  'Apprentice Warden': '学徒守护者',
  Headhunter: '猎头英雄',
  'Ice Golem': '冰人',
  'Sneaky Goblin': '隐秘哥布林',
  'Super Wall Breaker': '超级炸弹人',
  'Super Barbarian': '超级野蛮人',
  'Super Archer': '超级弓箭手',
  'Super Witch': '超级女巫',
  'Super Bowler': '超级巨石投手',
  'Super Dragon': '超级飞龙',
  'Super Yeti': '超级雪怪'
};

export function buildCompactGameStats(rawStatic) {
  const bMap = Object.fromEntries((rawStatic.buildings || []).map((b) => [b._id, b]));
  const sMap = Object.fromEntries((rawStatic.spells || []).map((s) => [s._id, s]));

  // 1. 闪电法术伤害表
  const lightningDamage = {};
  for (const lv of sMap[26000000]?.levels || []) {
    if (lv.level && Number(lv.damage) > 0) {
      lightningDamage[lv.level] = Number(lv.damage);
    }
  }

  // 2. 核心防御血量表
  const defenseLevels = {};
  for (const def of TRACKED_DEFENSES) {
    const entry = bMap[def.gameId];
    if (!entry || !Array.isArray(entry.levels)) continue;
    defenseLevels[def.id] = entry.levels
      .filter((l) => Number(l.level) >= def.minLv && Number(l.hitpoints) > 0)
      .map((l) => ({ level: Number(l.level), hp: Number(l.hitpoints) }));
  }

  // 3. 英雄装备全量 ID 映射
  const equipmentsById = {};
  for (const eq of rawStatic.equipment || []) {
    equipmentsById[eq._id] = {
      name: eq.name,
      hero: eq.hero || '',
      rarity: String(eq.rarity || 'Common').toLowerCase(),
      maxLevel: eq.levels?.[eq.levels.length - 1]?.level || 18
    };
  }

  // 4. 家乡兵种满级 DPS / HP 快照（用于自动比对增强/削弱）
  const troopStats = {};
  for (const t of rawStatic.troops || []) {
    if (t.village !== 'home') continue;
    const cnName = TROOP_EN_TO_CN[t.name];
    if (!cnName || !Array.isArray(t.levels) || t.levels.length === 0) continue;
    const top = t.levels[t.levels.length - 1];
    troopStats[cnName] = {
      maxLevel: Number(top.level || 1),
      dps: Number(top.dps || 0),
      hp: Number(top.hitpoints || 0)
    };
  }

  // 5. 最高大本等级
  const thBuilding = bMap[1000001];
  const maxTownHall = thBuilding?.levels?.[thBuilding.levels.length - 1]?.level || 19;

  return {
    maxTownHall,
    lightningDamage,
    defenseLevels,
    equipmentsById,
    troopStats
  };
}

// TH19 赛季（2026-11 ~ 2026-12）官方已实装平衡性调整基线；后续每日自动数值 diff 会覆盖/追加最新变动
const SEED_TROOP_BALANCE = {
  超级雪怪: { status: 'nerf', detail: '小雪怪触发阈值提高(释放延后)', date: '2026-11' },
  雪怪: { status: 'nerf', detail: '小雪怪触发阈值提高(释放延后)', date: '2026-11' },
  戈仑石人: { status: 'buff', detail: '小戈仑血量/秒伤提升', date: '2026-11' },
  野猪骑士: { status: 'buff', detail: '生命值提升', date: '2026-11' },
  掘地矿工: { status: 'buff', detail: '满级生命值提升', date: '2026-11' },
  皮卡超人: { status: 'buff', detail: '伤害提升', date: '2026-11' }
};

const SEED_EQUIPMENT_BALANCE = {
  狂暴宝石: { status: 'nerf', detail: '光环生效人口上限 260', date: '2026-11' },
  生命宝石: { status: 'nerf', detail: '光环生效人口上限 260', date: '2026-11' },
  火焰之心: { status: 'nerf', detail: '血量-8%/移除加伤/回血微降', date: '2026-11' },
  冰霜薄片: { status: 'buff', detail: '新增 +18~+84 DPS 加成', date: '2026-11' },
  冰冻之箭: { status: 'buff', detail: '全等级减速 +5%', date: '2026-11' }
};

export function diffGameStats(prevStats, nextStats, today = new Date().toISOString().slice(0, 10)) {
  const baseTroopBalance = {
    ...SEED_TROOP_BALANCE,
    ...(prevStats?.troopBalanceMap || {})
  };
  if (!prevStats || typeof prevStats !== 'object') {
    return {
      changes: [],
      troopBalanceMap: baseTroopBalance,
      equipmentBalanceMap: { ...SEED_EQUIPMENT_BALANCE }
    };
  }
  const changes = [];
  const troopBalanceMap = { ...baseTroopBalance };
  const equipmentBalanceMap = {
    ...SEED_EQUIPMENT_BALANCE,
    ...(prevStats.equipmentBalanceMap || {})
  };

  if (prevStats.maxTownHall && nextStats.maxTownHall > prevStats.maxTownHall) {
    changes.push(`最高大本更新至 TH${nextStats.maxTownHall}`);
  }

  for (const [lv, dmg] of Object.entries(nextStats.lightningDamage || {})) {
    const oldDmg = prevStats.lightningDamage?.[lv];
    if (oldDmg !== undefined && oldDmg !== dmg) {
      changes.push(`闪电法术 Lv.${lv} 伤害: ${oldDmg} → ${dmg}`);
    } else if (oldDmg === undefined) {
      changes.push(`新增闪电法术 Lv.${lv} (${dmg} 伤害)`);
    }
  }

  const defNameById = Object.fromEntries(TRACKED_DEFENSES.map((d) => [d.id, d.name]));
  for (const [defId, levels] of Object.entries(nextStats.defenseLevels || {})) {
    const oldLevels = new Map((prevStats.defenseLevels?.[defId] || []).map((l) => [l.level, l.hp]));
    for (const l of levels) {
      const prevHp = oldLevels.get(l.level);
      if (prevHp !== undefined && prevHp !== l.hp) {
        changes.push(`${defNameById[defId] || defId} Lv.${l.level} 血量: ${prevHp} → ${l.hp}`);
      } else if (prevHp === undefined && oldLevels.size > 0) {
        changes.push(`新增 ${defNameById[defId] || defId} Lv.${l.level} (${l.hp} HP)`);
      }
    }
  }

  for (const [eqId, meta] of Object.entries(nextStats.equipmentsById || {})) {
    if (!prevStats.equipmentsById?.[eqId]) {
      changes.push(`新增英雄装备: ${meta.name} (${meta.hero})`);
    }
  }

  // 自动监测兵种增强 / 削弱
  for (const [cnName, cur] of Object.entries(nextStats.troopStats || {})) {
    const old = prevStats.troopStats?.[cnName];
    if (!old) continue;
    const parts = [];
    let score = 0;
    if (cur.maxLevel > old.maxLevel) {
      parts.push(`新增 Lv.${cur.maxLevel}`);
      score += 1;
    } else {
      if (cur.dps !== old.dps) {
        parts.push(`秒伤 ${old.dps}→${cur.dps}`);
        score += cur.dps > old.dps ? 1 : -1;
      }
      if (cur.hp !== old.hp) {
        parts.push(`血量 ${old.hp}→${cur.hp}`);
        score += cur.hp > old.hp ? 1 : -1;
      }
    }
    if (parts.length > 0) {
      const status = score >= 0 ? 'buff' : 'nerf';
      const detail = parts.join(' / ');
      troopBalanceMap[cnName] = { status, detail, date: today };
      changes.push(`${cnName}${status === 'buff' ? '增强' : '削弱'}: ${detail}`);
    }
  }

  return {
    changes: changes.slice(0, 15),
    troopBalanceMap,
    equipmentBalanceMap
  };
}

async function main() {
  let prev = null;
  if (fs.existsSync(OUT_FILE)) {
    try {
      prev = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
    } catch (err) {
      prev = null;
    }
  }

  const res = await fetch(STATIC_DATA_URL, {
    headers: { 'User-Agent': 'coc-chief-helper-cloud-sync/1.0' }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching static_data.json`);
  const raw = await res.json();

  const today = new Date().toISOString().slice(0, 10);
  const compact = buildCompactGameStats(raw);
  const { changes, troopBalanceMap, equipmentBalanceMap } = diffGameStats(prev, compact, today);

  const output = {
    updatedAt: today,
    source: 'assets.clashk.ing/static_data.json',
    ...compact,
    troopBalanceMap,
    equipmentBalanceMap,
    recentChanges: changes.length > 0 ? changes : (prev?.recentChanges || [])
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(
    `Synced game stats (TH${output.maxTownHall}, ${Object.keys(output.troopStats).length} troops, ${Object.keys(output.equipmentsById).length} equipments, ${changes.length} diffs) -> ${OUT_FILE}`
  );
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error('[sync-game-stats] failed:', err.message);
    process.exitCode = 1;
  });
}
