/**
 * 全服大数据纯逻辑模块（零副作用，供前端 UI 与单元测试共用）
 * 涵盖：
 * 1. 六王装备双技能组合 & 战宠胜率榜排序与「我的村庄」配齐状态判定
 * 2. 热门配兵流派 -> 传奇杯高胜率英雄装备/战宠变种匹配
 * 3. 全服同本部落战三星率基准线对照（荣誉页 + 部落战大表哥）
 * 4. 全服 CWL 联赛段位阵容对比（本部落 Top 15/30 vs 同段位全服平均）
 * 5. 全球传奇杯 Top 200 玩家/部落搜索过滤
 */

const CWL_NAME_CN_BY_EN = {
  'Bronze League III': '青铜三',
  'Bronze League II': '青铜二',
  'Bronze League I': '青铜一',
  'Silver League III': '白银三',
  'Silver League II': '白银二',
  'Silver League I': '白银一',
  'Gold League III': '黄金三',
  'Gold League II': '黄金二',
  'Gold League I': '黄金一',
  'Crystal League III': '水晶三',
  'Crystal League II': '水晶二',
  'Crystal League I': '水晶一',
  'Master League III': '大师三',
  'Master League II': '大师二',
  'Master League I': '大师一',
  'Champion League III': '冠军三',
  'Champion League II': '冠军二',
  'Champion League I': '冠军一',
  'Titan League III': '泰坦三',
  'Titan League II': '泰坦二',
  'Titan League I': '泰坦一',
  'Legend League': '传奇联赛'
};

// 按装备短 ID 兜底识别史诗/神话装备及英文官方名（兼容旧快照或官方 API 的英文 equipment[] 字段）
const SPECIAL_EQUIP_BY_ID = {
  10: { key: 'giant_gauntlet', rarity: 'epic', nameEn: 'giant gauntlet' },
  13: { key: 'rocket_spear', rarity: 'epic', nameEn: 'rocket spear' },
  14: { key: 'spiky_ball', rarity: 'epic', nameEn: 'spiky ball' },
  15: { key: 'frozen_arrow', rarity: 'epic', nameEn: 'frozen arrow' },
  19: { key: 'heroic_torch', rarity: 'epic', nameEn: 'heroic torch' },
  22: { key: 'fireball', rarity: 'epic', nameEn: 'fireball' },
  32: { key: 'snake_bracelet', rarity: 'epic', nameEn: 'snake bracelet' },
  35: { key: 'dark_crown', rarity: 'epic', nameEn: 'dark crown' },
  39: { key: 'magic_mirror', rarity: 'epic', nameEn: 'magic mirror' },
  40: { key: 'electro_boots', rarity: 'epic', nameEn: 'electro boots' },
  41: { key: 'lavaloon_puppet', rarity: 'epic', nameEn: 'lavaloon puppet' },
  48: { key: 'action_figure', rarity: 'epic', nameEn: 'action figure' },
  49: { key: 'meteor_staff', rarity: 'epic', nameEn: 'meteor staff' },
  50: { key: 'frost_flake', rarity: 'epic', nameEn: 'frost flake' },
  51: { key: 'stick_horse', rarity: 'epic', nameEn: 'stick horse' },
  53: { key: 'rocket_backpack', rarity: 'epic', nameEn: 'rocket backpack' },
  60: { key: 'revenge_deck', rarity: 'epic', nameEn: 'revenge deck' },
  63: { key: 'blizzard_axe', rarity: 'legendary', nameEn: 'blizzard axe' }
};

const KNOWN_COMMON_EQUIP_IDS = new Set([
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 16, 17, 20, 24, 34, 42, 43, 44, 47, 52, 56, 57, 59, 61
]);

const EQUIP_EN_BY_KEY = Object.fromEntries(
  Object.values(SPECIAL_EQUIP_BY_ID).map((v) => [v.key, v.nameEn])
);

// 中文配兵标题关键词 -> War Report 精确流派 key（必须按更长/更具体流派词优先排列，绝不拼接辅助清边兵种）
const ARMY_TITLE_TO_VARIANT_KEY = [
  { cn: '皮卡泰坦小队超级雪怪', en: 'p e k k a titan squad super yeti' },
  { cn: '皮卡泰坦小队', en: 'p e k k a titan squad' },
  { cn: '皮卡泰坦', en: 'p e k k a titan squad' },
  { cn: '遗迹女巫投矛手', en: 'ruin witch thrower' },
  { cn: '天使超级蓝胖', en: 'healer super bowler' },
  { cn: '天使超蓝胖', en: 'healer super bowler' },
  { cn: '天使投矛手', en: 'healer thrower' },
  { cn: '双龙骑士', en: 'dragon dragon rider' },
  { cn: '飞龙龙骑', en: 'dragon dragon rider' },
  { cn: '飞龙小队', en: 'dragons squad' },
  { cn: '气球小队', en: 'balloon squad' },
  { cn: '石巫小队', en: 'golem witch squad' },
  { cn: '野猪小队', en: 'hog rider squad' },
  { cn: '矿工小队', en: 'miner squad' },
  { cn: '蛮弓小队', en: 'barch squad' },
  { cn: '胖法小队', en: 'giant wizard squad' },
  { cn: '火箭气球', en: 'rocket balloon' },
  { cn: '雷电飞龙', en: 'electro dragon' },
  { cn: '雷龙', en: 'electro dragon' },
  { cn: '雷电泰坦', en: 'electro titan' },
  { cn: '超级雪怪', en: 'super yeti' },
  { cn: '超雪怪', en: 'super yeti' },
  { cn: '超级巨石投手', en: 'super bowler' },
  { cn: '超蓝胖', en: 'super bowler' },
  { cn: '流星石人', en: 'meteor golem' },
  { cn: '根蔓骑士', en: 'root rider' },
  { cn: '投矛手', en: 'thrower' },
  { cn: '天使推进', en: 'healer' }
];

function toFinite(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function round1(n) {
  return Math.round(toFinite(n, 0) * 10) / 10;
}

function parsePercentStrict(val) {
  if (val === null || val === undefined || typeof val === 'boolean' || typeof val === 'object') {
    return null;
  }
  if (typeof val === 'string' && val.trim() === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return n;
}

export function safeLocalAssetPath(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (/^\.\/assets\/[a-z0-9_./-]+$/i.test(s) && !s.includes('..')) {
    return s;
  }
  return '';
}

export function translateWarLeagueName(nameEn) {
  const raw = String(nameEn || '').trim();
  if (!raw || raw.toLowerCase() === 'unranked') return '未定级';
  return CWL_NAME_CN_BY_EN[raw] || raw;
}

export function normalizeGlobalMeta(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      updatedAt: '',
      equipmentMeta: null,
      warBenchmarks: null,
      cwlBenchmarks: null,
      legendLeaderboard: null
    };
  }
  const eq = raw.equipmentMeta && typeof raw.equipmentMeta === 'object' ? raw.equipmentMeta : null;
  const war = raw.warBenchmarks && typeof raw.warBenchmarks === 'object' ? raw.warBenchmarks : null;
  const cwl = raw.cwlBenchmarks && typeof raw.cwlBenchmarks === 'object' ? raw.cwlBenchmarks : null;
  const lb = raw.legendLeaderboard && typeof raw.legendLeaderboard === 'object' ? raw.legendLeaderboard : null;

  const cleanHeroes =
    eq && Array.isArray(eq.heroes)
      ? eq.heroes
          .filter((h) => h && typeof h === 'object')
          .map((h) => ({
            ...h,
            heroIcon: safeLocalAssetPath(h.heroIcon),
            combos: Array.isArray(h.combos)
              ? h.combos.map((c) => ({
                  ...c,
                  equipments: Array.isArray(c?.equipments)
                    ? c.equipments.map((e) => ({ ...e, icon: safeLocalAssetPath(e?.icon) }))
                    : []
                }))
              : [],
            pets: Array.isArray(h.pets)
              ? h.pets.map((p) => ({ ...p, icon: safeLocalAssetPath(p?.icon) }))
              : []
          }))
      : [];

  const cleanVariants = {};
  if (eq && eq.armyVariants && typeof eq.armyVariants === 'object' && !Array.isArray(eq.armyVariants)) {
    for (const [k, v] of Object.entries(eq.armyVariants)) {
      if (!v || typeof v !== 'object') continue;
      cleanVariants[k] = {
        ...v,
        heroes: Array.isArray(v.heroes)
          ? v.heroes.map((vh) => ({
              ...vh,
              heroIcon: safeLocalAssetPath(vh?.heroIcon),
              topCombos: Array.isArray(vh?.topCombos)
                ? vh.topCombos.map((tc) => ({
                    ...tc,
                    equipments: Array.isArray(tc?.equipments)
                      ? tc.equipments.map((e) => ({ ...e, icon: safeLocalAssetPath(e?.icon) }))
                      : []
                  }))
                : [],
              topPets: Array.isArray(vh?.topPets)
                ? vh.topPets.map((tp) => ({ ...tp, icon: safeLocalAssetPath(tp?.icon) }))
                : []
            }))
          : []
      };
    }
  }

  return {
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    equipmentMeta:
      cleanHeroes.length > 0
        ? {
            source: String(eq.source || 'War Report'),
            date: String(eq.date || ''),
            totalAttacks: Math.max(0, toFinite(eq.totalAttacks, 0)),
            totalPlayers: Math.max(0, toFinite(eq.totalPlayers, 0)),
            overallThreeStarRate: toFinite(eq.overallThreeStarRate, 0),
            overallAvgStars: toFinite(eq.overallAvgStars, 0),
            overallAvgDestruction: toFinite(eq.overallAvgDestruction, 0),
            heroes: cleanHeroes,
            armyVariants: cleanVariants
          }
        : null,
    warBenchmarks:
      war && war.byTownHall && typeof war.byTownHall === 'object' && !Array.isArray(war.byTownHall)
        ? {
            source: String(war.source || 'ClashKing'),
            period: String(war.period || ''),
            byTownHall: war.byTownHall
          }
        : null,
    cwlBenchmarks:
      cwl && Array.isArray(cwl.leagues) && cwl.leagues.length > 0
        ? {
            source: String(cwl.source || 'ClashKing'),
            season: String(cwl.season || ''),
            clanCount: Math.max(0, toFinite(cwl.clanCount, 0)),
            registeredPlayerCount: Math.max(0, toFinite(cwl.registeredPlayerCount, 0)),
            maxObservedTh: Math.max(0, toFinite(cwl.maxObservedTh, 0)),
            leagues: cwl.leagues.filter((l) => l && typeof l === 'object')
          }
        : null,
    legendLeaderboard:
      lb && (Array.isArray(lb.players) || Array.isArray(lb.clans) || Array.isArray(lb.countries))
        ? {
            source: String(lb.source || 'War Report'),
            players: Array.isArray(lb.players) ? lb.players : [],
            clans: Array.isArray(lb.clans) ? lb.clans : [],
            countries: Array.isArray(lb.countries) ? lb.countries : []
          }
        : null
  };
}

function resolveEquipmentMeta(eq) {
  const id = Number(eq?.id);
  const special = Number.isFinite(id) ? SPECIAL_EQUIP_BY_ID[id] : null;
  const key = eq?.key || special?.key || null;
  const rawRarity = String(eq?.rarity || '').toLowerCase();
  let rarity = 'unknown';
  if (rawRarity === 'common' || rawRarity === 'epic' || rawRarity === 'legendary') {
    rarity = rawRarity;
  } else if (special?.rarity) {
    rarity = special.rarity;
  } else if (Number.isFinite(id) && KNOWN_COMMON_EQUIP_IDS.has(id)) {
    rarity = 'common';
  } else if (key) {
    rarity = 'epic';
  }
  const nameEn = String(eq?.nameEn || special?.nameEn || (key ? EQUIP_EN_BY_KEY[key] : '') || '')
    .trim()
    .toLowerCase();
  return {
    id,
    key,
    rarity,
    name: String(eq?.name || key || '装备'),
    nameEn
  };
}

/**
 * 判定一套双技能组合相对「我的村庄 / 官方档案 / 缺装备排雷」的拥有状态：
 * - 区分 common、epic、legendary 与 unknown
 * - 同时兼容 officialPlayer.equipment 与 officialPlayer.heroEquipment
 * - 逐件核对官方实际持有清单与本地排雷/已成型集合；信息不足返回 unknown，禁止混入「仅看已配齐」
 */
export function evaluateComboOwnership(combo, profile = null, officialPlayer = null) {
  const rawEqs = Array.isArray(combo?.equipments) ? combo.equipments : [];
  const eqs = rawEqs.map(resolveEquipmentMeta);
  const specialCount = eqs.filter((e) => e.rarity !== 'common').length;

  const missingSet = new Set(Array.isArray(profile?.missingItems) ? profile.missingItems : []);
  const readyKeys = new Set();
  const readyShortIds = new Set();
  if (Array.isArray(profile?.readyEpics)) {
    for (const item of profile.readyEpics) {
      if (typeof item === 'string' && item.trim()) {
        readyKeys.add(item.trim());
      } else if (item && typeof item === 'object') {
        if (typeof item.key === 'string' && item.key.trim()) {
          readyKeys.add(item.key.trim());
        }
        const gid = Number(item.gameId ?? item.id);
        if (Number.isFinite(gid) && gid >= 0) {
          readyShortIds.add(gid >= 90000000 ? gid - 90000000 : gid);
        }
      }
    }
  }

  // 解析器将神话/新版本装备（如 90000063 暴风雪战斧）存入 unknownNewEquipments
  const ownedSpecialShortIds = new Set(readyShortIds);
  if (Array.isArray(profile?.unknownNewEquipments)) {
    for (const item of profile.unknownNewEquipments) {
      if (!item || typeof item !== 'object') continue;
      if (Number(item.level ?? 0) <= 0) continue;
      const rawId = Number(item.id ?? item.gameId);
      if (Number.isFinite(rawId) && rawId >= 0) {
        ownedSpecialShortIds.add(rawId >= 90000000 ? rawId - 90000000 : rawId);
      }
    }
  }

  const officialEquipList = Array.isArray(officialPlayer?.equipment)
    ? officialPlayer.equipment
    : Array.isArray(officialPlayer?.heroEquipment)
      ? officialPlayer.heroEquipment
      : [];
  const hasOfficialEquip = officialEquipList.length > 0;
  const officialOwnedNames = new Set(
    officialEquipList
      .filter((item) => item && Number(item.level ?? 1) > 0)
      .map((item) => String(item.name || '').trim().toLowerCase())
      .filter(Boolean)
  );

  // 村庄导出 JSON 中若导入过装备或 readyEpics / unknownNewEquipments / missingItems
  const hasManualMissing = missingSet.size > 0;
  const hasImportedProfile =
    Boolean(profile?.importedAt) ||
    readyKeys.size > 0 ||
    ownedSpecialShortIds.size > 0;
  const hasCompleteExportInventory =
    Boolean(profile?.importedAt) && Array.isArray(profile?.unknownNewEquipments);
  const hasAnySignal = hasOfficialEquip || hasImportedProfile || hasManualMissing;

  if (!hasAnySignal || eqs.length === 0) {
    return { status: 'unknown', label: '', missingNames: [], epicCount: specialCount };
  }

  const missingNames = [];
  const unknownNames = [];

  for (const eq of eqs) {
    if (eq.rarity === 'common') continue;

    // 1. 明确在缺失/未成型清单中
    if (eq.key && missingSet.has(eq.key)) {
      missingNames.push(eq.name);
      continue;
    }

    // 2. 已有官方快照装备列表：逐件核对真实持有状态（含暴风雪战斧等神话装备）
    if (hasOfficialEquip) {
      if (eq.nameEn && officialOwnedNames.has(eq.nameEn)) {
        continue;
      }
      if (eq.nameEn) {
        missingNames.push(eq.name);
        continue;
      }
      unknownNames.push(eq.name);
      continue;
    }

    // 3. 无官方装备列表但有本地村庄导入（readyEpics + unknownNewEquipments）
    if (hasImportedProfile) {
      if ((eq.key && readyKeys.has(eq.key)) || (Number.isFinite(eq.id) && ownedSpecialShortIds.has(eq.id))) {
        continue;
      }
      // 完整导入的村庄 JSON 已扫描全部 900000xx 装备：若神话装备未出现在 unknownNewEquipments，则明确缺失
      if (hasCompleteExportInventory && eq.rarity === 'legendary') {
        missingNames.push(eq.name);
        continue;
      }
      unknownNames.push(eq.name);
      continue;
    }

    // 4. 仅手工勾选了排雷但未导入任何村庄档案：非缺失的史诗/神话无法确认是否真拥有
    unknownNames.push(eq.name);
  }

  if (missingNames.length > 0) {
    return {
      status: 'missing',
      label: `缺：${missingNames.join(' / ')}`,
      missingNames,
      epicCount: specialCount
    };
  }

  if (unknownNames.length > 0) {
    return {
      status: 'unknown',
      label: '',
      missingNames: [],
      unknownNames,
      epicCount: specialCount
    };
  }

  return {
    status: 'ready',
    label: specialCount === 0 ? '✓ 零史诗可用' : '✓ 已配齐',
    missingNames: [],
    epicCount: specialCount
  };
}

/**
 * 排序英雄双技能组合：
 * - usage：按出场次数 / 使用率降序
 * - threeStar：按三星率降序；基于原始场次比判断可信门槛（>= 200 场或原始使用率 >= 1%），防止四舍五入绕过
 */
export function sortHeroCombos(combos = [], sortBy = 'usage', heroTotalAttacks = 0) {
  const list = Array.isArray(combos) ? [...combos] : [];
  if (sortBy === 'threeStar') {
    const safeTotal = toFinite(heroTotalAttacks, 0);
    const isReliable = (c) => {
      const attacks = toFinite(c?.attacks, 0);
      if (attacks >= 200) return true;
      if (safeTotal > 0) return attacks / safeTotal >= 0.01;
      if (c && c.rawUsageRate !== undefined && Number.isFinite(Number(c.rawUsageRate))) {
        return Number(c.rawUsageRate) >= 1;
      }
      return false;
    };
    return list.sort((a, b) => {
      const ra = isReliable(a) ? 1 : 0;
      const rb = isReliable(b) ? 1 : 0;
      if (rb !== ra) return rb - ra;
      const tDiff = toFinite(b?.threeStarRate, 0) - toFinite(a?.threeStarRate, 0);
      if (tDiff !== 0) return tDiff;
      return toFinite(b?.attacks, 0) - toFinite(a?.attacks, 0);
    });
  }
  return list.sort((a, b) => {
    const uDiff = toFinite(b?.attacks, 0) - toFinite(a?.attacks, 0);
    if (uDiff !== 0) return uDiff;
    return toFinite(b?.threeStarRate, 0) - toFinite(a?.threeStarRate, 0);
  });
}

/**
 * 为热门配兵详情弹窗匹配传奇杯同流派的英雄装备与战宠变种：
 * 1. 优先精确匹配英文原名 / 标题英文名
 * 2. 其次仅匹配配兵标题中的中文流派词（长词/具体词优先，绝不把辅助清边兵种拼入，避免串流派）
 * 3. 无法确定流派时返回 null 隐藏推荐，宁缺毋滥
 */
export function findArmyBattleVariants(army, equipmentMeta) {
  const variants = equipmentMeta?.armyVariants;
  if (!army || !variants || typeof variants !== 'object') return null;
  if (Object.keys(variants).length === 0) return null;

  const normalizeKey = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, ' ')
      .trim();

  // 1. 原始英文名或标题直接精确匹配
  const rawCandidates = [army.rawName, army.sourceName, army.title].filter(Boolean);
  for (const cand of rawCandidates) {
    const nk = normalizeKey(cand);
    if (nk && variants[nk]) return variants[nk];
  }

  // 2. 仅按配兵标题匹配精确中文流派词（更具体/更长词在前）
  const titleText = String(army.title || '');
  if (titleText) {
    for (const hint of ARMY_TITLE_TO_VARIANT_KEY) {
      if (titleText.includes(hint.cn) && variants[hint.en]) {
        return variants[hint.en];
      }
    }
    // 英文标题中出现完整短语词边界匹配（按 key 长度降序，优先最具体变体）
    const titleLower = normalizeKey(titleText);
    const sortedKeys = Object.keys(variants).sort((a, b) => b.length - a.length);
    for (const k of sortedKeys) {
      if (k.length < 4) continue;
      if (` ${titleLower} `.includes(` ${k} `)) {
        return variants[k];
      }
    }
  }

  return null;
}

/**
 * 计算个人/成员部落战三星率与全服同本基准线的差值（严格区分 null/空串/越界与真实 0%）
 */
export function computeWarBenchmarkDelta(tripleRate, townHall, warBenchmarks) {
  const th = Number(townHall);
  if (!Number.isInteger(th) || th < 9) return null;
  const ref = warBenchmarks?.byTownHall?.[String(th)];
  const rawBenchmark = parsePercentStrict(ref?.threeStarRate);
  if (rawBenchmark === null) return null;

  const benchmarkRate = round1(rawBenchmark);
  const period = String(warBenchmarks?.period || '').slice(0, 7);
  const parsedPlayerRate = parsePercentStrict(tripleRate);

  if (parsedPlayerRate === null) {
    return {
      townHall: th,
      benchmarkRate,
      avgStars: toFinite(ref.avgStars, 0),
      avgDestruction: toFinite(ref.avgDestruction, 0),
      period,
      delta: null,
      tone: 'neutral',
      shortLabel: `TH${th}全服均线 ${benchmarkRate}%`,
      detailLabel: `全服 TH${th} 平均三星率 ${benchmarkRate}%`
    };
  }

  const delta = round1(parsedPlayerRate - benchmarkRate);
  const tone = delta >= 2 ? 'pos' : delta <= -2 ? 'neg' : 'neutral';
  const signed = delta > 0 ? `+${delta}%` : `${delta}%`;
  const verdict = delta >= 2 ? '领先全服' : delta <= -2 ? '低于全服' : '持平全服';
  return {
    townHall: th,
    benchmarkRate,
    avgStars: toFinite(ref.avgStars, 0),
    avgDestruction: toFinite(ref.avgDestruction, 0),
    period,
    delta,
    tone,
    signedDelta: signed,
    shortLabel: `${signed} vs 全服${th}本`,
    detailLabel: `${verdict} ${signed}（TH${th}全服均值 ${benchmarkRate}%）`
  };
}

/**
 * 对比当前兄弟部落 Top N 阵容 vs 全服同段位 CWL 联赛平均大本构成
 * - 均本采用完整原始大本分布计算，绝不将低本虚高折算到 TH15
 * - 在部人数不足 15/30 人时明确提示缺员人数，不下完整阵容冲段结论
 */
export function compareClanWithCwlBenchmark(clan, cwlBenchmarks, options = {}) {
  const leagues = Array.isArray(cwlBenchmarks?.leagues) ? cwlBenchmarks.leagues : [];
  if (leagues.length === 0) return null;

  const requestedLeagueId = Number(options.leagueId);
  const requestedWarSize = Number(options.warSize) === 30 ? 30 : 15;
  const clanLeagueEn = String(clan?.warLeague || '').trim();

  let matched = null;
  if (Number.isFinite(requestedLeagueId) && requestedLeagueId > 0) {
    matched =
      leagues.find((l) => l.leagueId === requestedLeagueId && l.warSize === requestedWarSize) ||
      leagues.find((l) => l.leagueId === requestedLeagueId);
  }
  if (!matched && clanLeagueEn) {
    matched =
      leagues.find((l) => l.nameEn.toLowerCase() === clanLeagueEn.toLowerCase() && l.warSize === requestedWarSize) ||
      leagues.find((l) => l.nameEn.toLowerCase() === clanLeagueEn.toLowerCase());
  }
  if (!matched) {
    matched =
      leagues.find((l) => l.leagueId === 48000015 && l.warSize === 15) ||
      leagues[0];
  }
  if (!matched) return null;

  const effectiveWarSize = matched.warSize;
  const has30v30 = leagues.some((l) => l.leagueId === matched.leagueId && l.warSize === 30);

  const rawMembers = Array.isArray(clan?.members) ? clan.members : [];
  const memberThs = rawMembers
    .map((m) => Number(m?.townHallLevel ?? m?.townhallLevel ?? m?.th ?? 0))
    .filter((th) => Number.isInteger(th) && th >= 1)
    .sort((a, b) => b - a);
  const lineup = memberThs.slice(0, effectiveWarSize);
  const lineupCount = lineup.length;

  const maxObservedTh = Math.max(
    toFinite(cwlBenchmarks?.maxObservedTh, 0),
    ...(matched.avgLineup || []).map((x) => toFinite(x.th, 0))
  );
  const topBucketTh = maxObservedTh || 18;
  const clanHasHigherThanObserved = lineup.some((th) => th > topBucketTh);

  const buckets = [topBucketTh, topBucketTh - 1, topBucketTh - 2];
  const rows = [];
  for (const th of buckets) {
    const isTopBucket = th === topBucketTh;
    const benchEntry = (matched.avgLineup || []).find((x) => Number(x.th) === th);
    const benchAvgCount = toFinite(benchEntry?.avgCount, 0);
    const clanCount = lineup.filter((mTh) => (isTopBucket ? mTh >= th : mTh === th)).length;

    rows.push({
      label: isTopBucket && clanHasHigherThanObserved ? `TH${th}+` : `TH${th}`,
      th,
      clanCount,
      benchAvgCount: round1(benchAvgCount),
      diff: round1(clanCount - benchAvgCount)
    });
  }

  const lowerTh = topBucketTh - 3;
  const clanOther = lineup.filter((mTh) => mTh <= lowerTh).length;
  const benchSumTop3 = rows.reduce((s, r) => s + r.benchAvgCount, 0);
  const benchOther = Math.max(0, round1(effectiveWarSize - benchSumTop3));
  rows.push({
    label: `TH${lowerTh}及以下`,
    th: lowerTh,
    clanCount: clanOther,
    benchAvgCount: benchOther,
    diff: round1(clanOther - benchOther)
  });

  // 本部落真实均本（按完整原始大本计算；若过渡季存在高于基准顶本的大本，与基准同口径按 topBucketTh 封顶比较）
  const clanAvgTh =
    lineupCount > 0
      ? round1(lineup.reduce((s, mTh) => s + Math.min(mTh, topBucketTh), 0) / lineupCount)
      : 0;

  // 全服段位真实均本：优先使用同步端基于完整 townHallDistribution 算出的 avgTownHall
  let benchAvgTh = 0;
  if (matched.avgTownHall !== undefined && Number.isFinite(Number(matched.avgTownHall)) && Number(matched.avgTownHall) > 0) {
    benchAvgTh = round1(Number(matched.avgTownHall));
  } else {
    const knownWeighted = (matched.avgLineup || []).reduce(
      (s, x) => s + toFinite(x.th, 0) * toFinite(x.avgCount, 0),
      0
    );
    const knownCount = (matched.avgLineup || []).reduce((s, x) => s + toFinite(x.avgCount, 0), 0);
    benchAvgTh = knownCount > 0 ? round1(knownWeighted / knownCount) : 0;
  }

  const avgThDelta = lineupCount >= effectiveWarSize ? round1(clanAvgTh - benchAvgTh) : 0;
  const missingMembers = Math.max(0, effectiveWarSize - lineupCount);

  let verdict = '数据不足';
  let tone = 'muted';
  if (lineupCount === 0) {
    verdict = `暂无成员大本数据，无法对照 ${effectiveWarSize}v${effectiveWarSize} 阵容`;
    tone = 'muted';
  } else if (missingMembers > 0) {
    verdict = `在部 ${lineupCount}/${effectiveWarSize} 人（缺 ${missingMembers} 人），凑齐满员后再评定冲段实力`;
    tone = 'muted';
  } else if (avgThDelta >= 0.35) {
    verdict = '高于同段位均线 · 具备冲段实力';
    tone = 'emerald';
  } else if (avgThDelta <= -0.35) {
    verdict = '略低于同段位均线 · 建议保星稳守';
    tone = 'crimson';
  } else {
    verdict = '贴近同段位均线 · 稳步保级冲前';
    tone = 'gold';
  }

  return {
    leagueId: matched.leagueId,
    nameEn: matched.nameEn,
    nameZh: matched.nameZh,
    warSize: effectiveWarSize,
    has30v30,
    season: String(cwlBenchmarks.season || ''),
    clanCountInLeague: toFinite(matched.clanCount, 0),
    lineupCount,
    missingMembers,
    clanAvgTh,
    benchAvgTh,
    avgThDelta,
    clanHasHigherThanObserved,
    topBucketTh,
    verdict,
    tone,
    rows
  };
}

/**
 * 过滤全球传奇杯 Top 200 玩家或部落榜单
 */
export function filterLegendLeaderboard(items = [], query = '') {
  const list = Array.isArray(items) ? items : [];
  const q = String(query || '').trim().toLowerCase();
  if (!q) return list;
  const qNoHash = q.replace(/^#/, '');
  return list.filter((item) => {
    if (!item || typeof item !== 'object') return false;
    const hay = `${item.name || ''} ${item.tag || ''} ${item.clanName || ''} ${item.clanTag || ''} ${item.countryName || ''} ${item.countryCode || ''}`.toLowerCase();
    return hay.includes(q) || (qNoHash && hay.includes(qNoHash));
  });
}
