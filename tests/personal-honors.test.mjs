import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SAMPLE_EXPORT_JSON,
  parseVillageExportJson,
  parseOfficialPlayerToVillage
} from '../web/js/core/village-parser.js?v=20261224-20';
import {
  computeVillageProgress8D,
  createGrowthSnapshot,
  diffGrowthSnapshots,
  extractCareerHighlights,
  mergePartialHighlightsWithPrev,
  evaluateHonorBadges,
  generateChiefTitle
} from '../web/js/core/personal-honors.js?v=20261225-4';

const EXPECTED_8D_KEYS = [
  'heroes',
  'equipment',
  'defenses',
  'walls',
  'pets',
  'units',
  'spells',
  'builderBase'
];

const EXPECTED_BADGE_IDS = [
  'queen_100',
  'six_heroes_elite',
  'blizzard_axe',
  'epic_collector',
  'wall_grinder',
  'th19_pioneer',
  'triple_centurion',
  'speed_runner',
  'streak_king',
  'clan_veteran',
  'legend_hall',
  'war_star_hero'
];

test('village-parser & computeVillageProgress8D: extracts real TH19 8D progressStats from SAMPLE_EXPORT_JSON', () => {
  const parsed = parseVillageExportJson(SAMPLE_EXPORT_JSON);
  assert.ok(parsed.progressStats, 'progressStats should exist on parsed JSON');

  const ps = parsed.progressStats;
  assert.equal(ps.heroes.count, 6);
  assert.equal(ps.heroes.levelSum, 100 + 101 + 85 + 48 + 80 + 24);
  assert.equal(ps.heroes.maxSum, 510);

  assert.equal(ps.equipment.readyEpics, 9);
  assert.equal(ps.equipment.totalEpics, 16);
  assert.equal(ps.equipment.mythicCount, 1);
  assert.ok(ps.equipment.avgEpicLevel > 15);

  // 核心防御必须过滤城墙 1000010 与非防御建筑
  assert.ok(ps.defenses.buildingCount > 10 && ps.defenses.buildingCount < 50);
  assert.ok(ps.defenses.totalLevel > 0);
  assert.ok(ps.defenses.maxEstimate >= ps.defenses.totalLevel);

  // 精确统计 350 块 TH19 城墙（120 块 Lv.19 + 140 块 Lv.18 + 90 块 Lv.17）
  assert.equal(ps.walls.totalCount, 350);
  assert.equal(ps.walls.maxWallLevel, 19);
  assert.equal(ps.walls.maxCount, 120);
  assert.equal(ps.walls.highLevelCount, 260);

  assert.equal(ps.pets.unlockedCount, 12);
  assert.ok(ps.pets.levelSum > 100 && ps.pets.maxSum === 150);

  assert.ok(ps.units.unlockedCount >= 18 && ps.units.levelSum > 100);
  assert.ok(ps.spells.unlockedCount >= 10 && ps.spells.levelSum > 60);

  assert.equal(ps.builderBase.bhLevel, 10);
  assert.equal(ps.builderBase.heroSum, 65);
  assert.ok(ps.builderBase.buildingAvgPct >= 80 && ps.builderBase.buildingAvgPct <= 100);

  const progress = computeVillageProgress8D(parsed);
  assert.equal(progress.mode, 'full_json');
  assert.equal(progress.availableCount, 8);
  assert.deepEqual(progress.dimensions.map((d) => d.key), EXPECTED_8D_KEYS);
  for (const dim of progress.dimensions) {
    assert.equal(dim.available, true, `${dim.key} should be available in full_json`);
    assert.ok(dim.pct > 0 && dim.pct <= 100, `${dim.key} pct=${dim.pct} out of range`);
    assert.ok(dim.label && dim.detail);
  }
  const expectedAvg = Math.round(
    progress.dimensions.reduce((s, d) => s + d.pct, 0) / 8
  );
  assert.equal(progress.overallPct, expectedAvg);
});

test('parseOfficialPlayerToVillage & computeVillageProgress8D: official API degradation, same-tag preservation & cross-account isolation', () => {
  const jsonProfile = { ...parseVillageExportJson(SAMPLE_EXPORT_JSON), tag: '#QCLJJRU08' };

  const apiPlayer = {
    tag: '#QCLJJRU08',
    name: '小白龙',
    clanTag: '#2RUUUJ8JJ',
    clanName: '梦回大唐',
    th: 19,
    warStars: 1398,
    bestTrophies: 3399,
    heroes: [
      { name: 'Barbarian King', level: 102, maxLevel: 115 },
      { name: 'Archer Queen', level: 102, maxLevel: 115 },
      { name: 'Grand Warden', level: 85, maxLevel: 90 },
      { name: 'Royal Champion', level: 50, maxLevel: 60 },
      { name: 'Minion Prince', level: 81, maxLevel: 100 },
      { name: 'Dragon Duke', level: 25, maxLevel: 30 }
    ],
    equipment: [
      { name: 'Electro Boots', level: 27, maxLevel: 27 },
      { name: 'Rocket Spear', level: 27, maxLevel: 27 },
      { name: 'Spiky Ball', level: 27, maxLevel: 27 },
      { name: 'Blizzard Axe', level: 26, maxLevel: 33 }
    ],
    spells: { lightning: 14, earthquake: 8 }
  };

  // 1. 同账号官方同步：保留旧 JSON 的 progressStats（且为独立拷贝不共享引用）
  const sameAccount = parseOfficialPlayerToVillage(apiPlayer, jsonProfile);
  assert.equal(sameAccount.isAccountSwitch, false);
  assert.ok(sameAccount.progressStats);
  assert.equal(sameAccount.progressStats.walls.totalCount, 350);
  assert.notEqual(sameAccount.progressStats, jsonProfile.progressStats);

  const sameProgress = computeVillageProgress8D(sameAccount, apiPlayer);
  assert.equal(sameProgress.mode, 'full_json');
  assert.equal(sameProgress.availableCount, 8);

  // 2. 切换不同账号：严格隔离，progressStats 必须置为 null，不继承前号城墙与防御
  const otherAccount = parseOfficialPlayerToVillage(
    { ...apiPlayer, tag: '#OTHER888', name: '小号' },
    jsonProfile
  );
  assert.equal(otherAccount.isAccountSwitch, true);
  assert.equal(otherAccount.progressStats, null);

  // 官方同步模式降级：仅 heroes / equipment / spells 可用，其余 5 维标 available: false 且 overallPct 仅对可用维度求均值
  const apiProgress = computeVillageProgress8D(otherAccount, apiPlayer);
  assert.equal(apiProgress.mode, 'official_api');
  assert.equal(apiProgress.availableCount, 3);

  const byKey = Object.fromEntries(apiProgress.dimensions.map((d) => [d.key, d]));
  assert.equal(byKey.heroes.available, true);
  assert.equal(byKey.equipment.available, true);
  assert.equal(byKey.spells.available, true);
  assert.equal(byKey.spells.pct, 100); // 14/14 闪电 + 8/8 地震

  for (const lockedKey of ['defenses', 'walls', 'pets', 'units', 'builderBase']) {
    assert.equal(byKey[lockedKey].available, false);
    assert.equal(byKey[lockedKey].pct, 0);
    assert.equal(byKey[lockedKey].detail, '导入 JSON 解锁');
  }

  const expectedApiAvg = Math.round((byKey.heroes.pct + byKey.equipment.pct + byKey.spells.pct) / 3);
  assert.equal(apiProgress.overallPct, expectedApiAvg);

  // 3. 空/手动档案降级到 manual 模式
  const manualProgress = computeVillageProgress8D({ townHall: 18 }, null);
  assert.equal(manualProgress.mode, 'manual');
  assert.equal(manualProgress.availableCount, 0);
  assert.equal(manualProgress.overallPct, 0);
});

test('createGrowthSnapshot & diffGrowthSnapshots: reports positive deltas accurately and isolates cross-account snapshots', () => {
  const baseProfile = { ...parseVillageExportJson(SAMPLE_EXPORT_JSON), tag: '#QCLJJRU08', warStars: 1390, bestTrophies: 4950 };
  const base8D = computeVillageProgress8D(baseProfile);
  const snap1 = createGrowthSnapshot(baseProfile, base8D, '2026-12-10T08:00:00.000Z');

  assert.equal(snap1.tag, '#QCLJJRU08');
  assert.equal(snap1.th, 19);
  assert.equal(snap1.heroSum, 438);
  assert.equal(snap1.readyEpics, 9);
  assert.equal(snap1.mythicCount, 1);
  assert.equal(snap1.maxWalls, 120);
  assert.equal(snap1.warStars, 1390);
  assert.equal(snap1.bestTrophies, 4950);
  assert.equal(snap1.id, 'snap_QCLJJRU08_2026-12-10');

  // 模拟 14 天后同一账号成长：六王 +3 级、成型史诗 +1 件、满墙 +18 块、战星 +12
  const snap2 = {
    ...snap1,
    id: 'snap_QCLJJRU08_2026-12-24',
    at: '2026-12-24T08:00:00.000Z',
    heroSum: snap1.heroSum + 3,
    readyEpics: snap1.readyEpics + 1,
    maxWalls: snap1.maxWalls + 18,
    warStars: snap1.warStars + 12,
    overallPct: snap1.overallPct + 3
  };

  const diff = diffGrowthSnapshots(snap1, snap2);
  assert.equal(diff.hasDiff, true);
  assert.equal(diff.daysApart, 14);
  assert.match(diff.summaryText, /^距上次更新：/);
  assert.match(diff.summaryText, /六王 \+3 级/);
  assert.match(diff.summaryText, /成型史诗 \+1 件/);
  assert.match(diff.summaryText, /满墙 \+18 块/);
  assert.match(diff.summaryText, /战星 \+12 ★/);
  assert.ok(diff.deltas.some((d) => d.key === 'heroSum' && d.delta === 3));

  // 跨账号绝不对比
  const otherSnap = { ...snap2, tag: '#DIFF999' };
  const crossDiff = diffGrowthSnapshots(snap1, otherSnap);
  assert.equal(crossDiff.hasDiff, false);
  assert.equal(crossDiff.summaryText, '');
  assert.deepEqual(crossDiff.deltas, []);

  // 缺少标签绝不对比
  const untaggedDiff = diffGrowthSnapshots({ ...snap1, tag: '' }, { ...snap2, tag: '' });
  assert.equal(untaggedDiff.hasDiff, false);

  // 无正向变化返回 hasDiff: false
  const noDiff = diffGrowthSnapshots(snap2, snap1);
  assert.equal(noDiff.hasDiff, false);
  assert.equal(noDiff.summaryText, '');
});

test('extractCareerHighlights: computes streaks, fastest triple, clan tenure, legend peak & milestones; survives season reset and empty input', () => {
  const now = new Date('2026-12-24T12:00:00.000Z');

  // 刻意按倒序传入 warHits（模拟 ClashKing 最新在前返回），验证仍按时间正序算最长连三
  const warHits = {
    items: [
      {
        war_data: { endTime: '20261222T100000.000Z', opponent: { name: '强敌丙' } },
        attacks: [
          { stars: 3, duration: 108, order: 1, defender: { townhallLevel: 19 } },
          { stars: 2, duration: 155, order: 2, defender: { townhallLevel: 19 } } // 打断连三
        ]
      },
      {
        war_data: { endTime: '20261218T100000.000Z', opponent: { name: '强敌乙' } },
        attacks: [
          { stars: 3, duration: 84, order: 1, defender: { townhallLevel: 19 } }, // 最快三星 84s TH19
          { stars: 3, duration: 0, order: 2, defender: { townhallLevel: 19 } }   // duration=0 不应污染最快三星
        ]
      },
      {
        war_data: { endTime: '20261212T100000.000Z', opponent: { name: '强敌甲' } },
        attacks: [
          { stars: 3, duration: 112, order: 1, defender: { townhallLevel: 18 } },
          { stars: 3, duration: 102, order: 2, defender: { townhallLevel: 19 } },
          { stars: 3, duration: 99, order: 3, defender: { townhallLevel: 19 } }
        ]
      }
    ]
  };
  // 时间正序出刀星数：3, 3, 3, 3, 3, 3, 2 -> 共 7 刀 6 三，最长连三 = 6！

  // 进退记录包含早期加入 -> 离开 -> 186 天前重新加入梦回大唐
  const joinLeave = {
    items: [
      { clan: '#2RUUUJ8JJ', clan_name: '梦回大唐', type: 'join', time: '2026-06-21T12:00:00.000Z' },
      { clan: '#2RUUUJ8JJ', clan_name: '梦回大唐', type: 'leave', time: '2026-05-01T12:00:00.000Z' },
      { clan: '#2RUUUJ8JJ', clan_name: '梦回大唐', type: 'join', time: '2025-01-01T12:00:00.000Z' }
    ]
  };

  // 模拟换季后 officialPlayer.trophies === 0，但历史赛季与 bestTrophies 仍有高杯纪录
  const legendHistory = {
    items: [
      { season: '2026-11', trophies: 5620, rank: 12800 },
      { season: '2026-10', trophies: 5310, rank: 0 }, // rank=0 必须忽略
      { season: '2026-09', trophies: 5840, rank: 4521 }
    ]
  };

  const officialPlayer = {
    tag: '#QCLJJRU08',
    clanTag: '#2RUUUJ8JJ',
    clanName: '梦回大唐',
    trophies: 0, // 换季重置为 0
    bestTrophies: 5400,
    warStars: 1398
  };

  const hl = extractCareerHighlights({
    playerTag: 'qcljjru08',
    warHits,
    joinLeave,
    legendHistory,
    officialPlayer,
    ownClanTag: '#2RUUUJ8JJ',
    now
  });

  assert.equal(hl.playerTag, '#QCLJJRU08');
  assert.equal(hl.totalAttacks, 7);
  assert.equal(hl.totalTriples, 6);
  assert.equal(hl.tripleRate, 85.7);
  assert.equal(hl.maxTripleStreak, 6);
  assert.equal(hl.fastestTripleSec, 84);
  assert.equal(hl.fastestTripleTarget, 'TH19');
  assert.equal(hl.currentClanTag, '#2RUUUJ8JJ');
  assert.equal(hl.currentClanName, '梦回大唐');
  assert.equal(hl.currentClanJoinDate, '2026-06-21');
  assert.equal(hl.currentClanDays, 186);
  assert.equal(hl.bestLegendTrophies, 5840);
  assert.equal(hl.bestLegendRank, 4521);
  assert.equal(hl.warStars, 1398);

  assert.ok(hl.autoMilestones.length >= 4 && hl.autoMilestones.length <= 6);
  assert.ok(hl.autoMilestones.some((m) => m.title.includes('84 秒平 19 本')));
  assert.ok(hl.autoMilestones.some((m) => m.title.includes('历史最长 6 连三')));
  assert.ok(hl.autoMilestones.some((m) => m.title.includes('梦回大唐并肩 186 天')));
  assert.ok(hl.autoMilestones.some((m) => m.title.includes('官方累计 1398 战星')));
  assert.ok(hl.autoMilestones.some((m) => m.title.includes('5840 杯') && m.title.includes('#4521')));

  // 空输入安全降级（不抛错、无 NaN、无虚构里程碑）
  const emptyHl = extractCareerHighlights();
  assert.equal(emptyHl.totalAttacks, 0);
  assert.equal(emptyHl.totalTriples, 0);
  assert.equal(emptyHl.tripleRate, 0);
  assert.equal(emptyHl.maxTripleStreak, 0);
  assert.equal(emptyHl.fastestTripleSec, null);
  assert.equal(emptyHl.fastestTripleTarget, '');
  assert.equal(emptyHl.currentClanDays, 0);
  assert.equal(emptyHl.bestLegendTrophies, 0);
  assert.equal(emptyHl.bestLegendRank, null);
  assert.equal(emptyHl.warStars, 0);
  assert.deepEqual(emptyHl.autoMilestones, []);
});

test('evaluateHonorBadges & generateChiefTitle: enforces exact unlock boundaries for all 12 badges and generates dynamic chief titles', () => {
  // 1. 刚好差 1 点未达标（全部 12 枚均应 locked，且 0/null 不得误触发 speed_runner）
  const almostProfile = {
    townHall: 18,
    heroes: [
      { key: 'bk', level: 100 },
      { key: 'aq', level: 99 },
      { key: 'gw', level: 80 },
      { key: 'rc', level: 50 },
      { key: 'mp', level: 70 },
      { key: 'dd', level: 20 } // sum = 419 < 420
    ],
    readyEpics: Array.from({ length: 7 }, (_, i) => ({ key: `e${i}`, level: 27 })),
    lowLevelEpics: Array.from({ length: 9 }, (_, i) => ({ key: `l${i}`, level: 1 })),
    progressStats: {
      walls: { totalCount: 325, maxCount: 100, highLevelCount: 199, maxWallLevel: 18 },
      equipment: { readyEpics: 7, totalEpics: 16, mythicCount: 0, avgEpicLevel: 12 }
    },
    warStars: 999,
    bestTrophies: 4999
  };
  const almostHighlights = {
    totalAttacks: 40,
    totalTriples: 29,
    tripleRate: 64.9,
    maxTripleStreak: 4,
    fastestTripleSec: 96,
    currentClanDays: 89,
    bestLegendTrophies: 4999,
    warStars: 999
  };

  const almostBadges = evaluateHonorBadges({
    profile: almostProfile,
    progress8D: computeVillageProgress8D(almostProfile),
    highlights: almostHighlights
  });
  assert.equal(almostBadges.length, 12);
  assert.deepEqual(almostBadges.map((b) => b.id), EXPECTED_BADGE_IDS);
  for (const b of almostBadges) {
    assert.equal(b.unlocked, false, `${b.id} should remain locked below threshold`);
    assert.ok(['mythic', 'gold', 'purple', 'emerald'].includes(b.tier));
    assert.ok(b.progressPct >= 0 && b.progressPct <= 100);
  }

  // 反例：fastestTripleSec 为 0 / null 以及战斧 level=0 绝不误解锁
  const zeroEdgeBadges = evaluateHonorBadges({
    profile: { townHall: 15, heroes: [], readyEpics: [], lowLevelEpics: [] },
    highlights: { fastestTripleSec: 0, totalAttacks: 9, totalTriples: 9, tripleRate: 100 },
    officialPlayer: { equipment: [{ name: 'Blizzard Axe', level: 0, maxLevel: 33 }] }
  });
  const zeroById = Object.fromEntries(zeroEdgeBadges.map((b) => [b.id, b]));
  assert.equal(zeroById.speed_runner.unlocked, false);
  assert.equal(zeroById.blizzard_axe.unlocked, false);
  assert.equal(zeroById.triple_centurion.unlocked, false); // 9 刀 < 10 刀样本门槛

  // 2. 刚好全部压线达标（全部 12 枚均应 unlocked）
  const maxedProfile = {
    townHall: 19,
    heroes: [
      { key: 'bk', level: 100 },
      { key: 'aq', level: 100 },
      { key: 'gw', level: 80 },
      { key: 'rc', level: 50 },
      { key: 'mp', level: 70 },
      { key: 'dd', level: 20 } // sum = 420
    ],
    readyEpics: Array.from({ length: 8 }, (_, i) => ({ key: `e${i}`, level: 27 })),
    lowLevelEpics: Array.from({ length: 8 }, (_, i) => ({ key: `l${i}`, level: 17 })),
    unknownNewEquipments: [{ id: 90000063, label: '蛮王 · 暴雪战斧（神话）', level: 26 }],
    progressStats: {
      walls: { totalCount: 350, maxCount: 120, highLevelCount: 200, maxWallLevel: 19 },
      equipment: { readyEpics: 8, totalEpics: 16, mythicCount: 1, avgEpicLevel: 22 }
    },
    warStars: 1000,
    bestTrophies: 5000
  };
  const maxedHighlights = {
    totalAttacks: 10,
    totalTriples: 7,
    tripleRate: 70, // >= 10 刀且 >= 65% 解锁 triple_centurion
    maxTripleStreak: 5,
    fastestTripleSec: 95,
    currentClanDays: 90,
    bestLegendTrophies: 5000,
    warStars: 1000
  };
  const maxed8D = computeVillageProgress8D(maxedProfile);
  const maxedBadges = evaluateHonorBadges({
    profile: maxedProfile,
    progress8D: maxed8D,
    highlights: maxedHighlights
  });
  assert.equal(maxedBadges.length, 12);
  for (const b of maxedBadges) {
    assert.equal(b.unlocked, true, `${b.id} should unlock at exact threshold`);
    assert.equal(b.progressPct, 100);
  }

  // 3. 称号生成：高光满配 TH19 神话战斧 + 连三战神
  const titleHero = generateChiefTitle({
    profile: maxedProfile,
    progress8D: maxed8D,
    highlights: maxedHighlights,
    badges: maxedBadges
  });
  assert.equal(titleHero.title, '19本神话战斧 · 铁血三星引擎');
  assert.equal(titleHero.tone, 'mythic');
  assert.match(titleHero.subtitle, /12\/12 枚荣誉勋章/);

  // 4. 空输入称号安全降级
  const fallbackTitle = generateChiefTitle();
  assert.ok(fallbackTitle.title.length > 0);
  assert.ok(fallbackTitle.subtitle.length > 0);
  assert.ok(['mythic', 'gold', 'purple', 'emerald'].includes(fallbackTitle.tone));
});

test('mergePartialHighlightsWithPrev: preserves real milestone IDs on partial failure and respects newer official clan/trophies', () => {
  const prevComplete = extractCareerHighlights({
    playerTag: '#QCLJJRU08',
    warHits: [
      { stars: 3, destruction: 100, duration: 88, defender_townhall: 19, war_end: '2026-12-20T12:00:00Z', opponent_name: 'OppA' },
      { stars: 3, destruction: 100, duration: 112, defender_townhall: 19, war_end: '2026-12-21T12:00:00Z', opponent_name: 'OppB' },
      { stars: 3, destruction: 100, duration: 105, defender_townhall: 19, war_end: '2026-12-22T12:00:00Z', opponent_name: 'OppC' },
      { stars: 3, destruction: 100, duration: 100, defender_townhall: 19, war_end: '2026-12-23T12:00:00Z', opponent_name: 'OppD' },
      { stars: 3, destruction: 100, duration: 96, defender_townhall: 19, war_end: '2026-12-24T12:00:00Z', opponent_name: 'OppE' }
    ],
    joinLeave: [
      { type: 'join', clan_tag: '#2U90Y9R29', clan_name: '云之巅', time: '2025-01-01T00:00:00Z' }
    ],
    legendHistory: [
      { season_id: '2026-11', trophies: 5850, rank: 12345 }
    ],
    officialPlayer: { tag: '#QCLJJRU08', clanTag: '#2U90Y9R29', clanName: '云之巅', warStars: 2200, bestTrophies: 5850 },
    ownClanTag: '#2U90Y9R29'
  });

  // 场景 A：warHits 接口失败，必须保留旧战绩字段与真实 ID 的 3 个战绩里程碑
  const freshWarFailed = extractCareerHighlights({
    playerTag: '#QCLJJRU08',
    warHits: [],
    joinLeave: [{ type: 'join', clan_tag: '#2U90Y9R29', clan_name: '云之巅', time: '2025-01-01T00:00:00Z' }],
    legendHistory: [{ season_id: '2026-11', trophies: 5850, rank: 12345 }],
    officialPlayer: { tag: '#QCLJJRU08', clanTag: '#2U90Y9R29', clanName: '云之巅', warStars: 2210, bestTrophies: 5850 },
    ownClanTag: '#2U90Y9R29'
  });
  const mergedA = mergePartialHighlightsWithPrev(freshWarFailed, prevComplete, { warFailed: true });
  assert.equal(mergedA.totalAttacks, 5);
  assert.equal(mergedA.fastestTripleSec, 88);
  assert.equal(mergedA.maxTripleStreak, 5);
  const idsA = mergedA.autoMilestones.map((m) => m.id);
  assert.ok(idsA.includes('ms_fastest_triple'));
  assert.ok(idsA.includes('ms_triple_streak'));
  assert.ok(idsA.includes('ms_triple_rate'));

  // 场景 B：joinLeave 接口失败且玩家未换部落，保留 ms_clan_tenure；若已换部落，采用新部落且不沿用旧坚守天数
  const freshJlSameClan = extractCareerHighlights({
    playerTag: '#QCLJJRU08',
    warHits: [],
    joinLeave: [],
    legendHistory: [],
    officialPlayer: { tag: '#QCLJJRU08', clanTag: '#2U90Y9R29', clanName: '云之巅', warStars: 2210, bestTrophies: 5900 }
  });
  const mergedSameClan = mergePartialHighlightsWithPrev(freshJlSameClan, prevComplete, {
    warFailed: true,
    jlFailed: true,
    legendFailed: true
  });
  assert.equal(mergedSameClan.currentClanTag, '#2U90Y9R29');
  assert.ok(mergedSameClan.currentClanDays > 0);
  assert.equal(mergedSameClan.bestLegendTrophies, 5900); // 取新旧较大值，不盖掉官方更高杯数
  assert.equal(mergedSameClan.bestLegendRank, 12345);
  assert.ok(mergedSameClan.autoMilestones.some((m) => m.id === 'ms_clan_tenure'));
  assert.ok(mergedSameClan.autoMilestones.some((m) => m.id === 'ms_legend_peak'));

  const freshJlNewClan = extractCareerHighlights({
    playerTag: '#QCLJJRU08',
    warHits: [],
    joinLeave: [],
    legendHistory: [],
    officialPlayer: { tag: '#QCLJJRU08', clanTag: '#NEWCLAN99', clanName: '新部落', warStars: 2210, bestTrophies: 5850 }
  });
  const mergedNewClan = mergePartialHighlightsWithPrev(freshJlNewClan, prevComplete, { jlFailed: true });
  assert.equal(mergedNewClan.currentClanTag, '#NEWCLAN99');
  assert.equal(mergedNewClan.currentClanName, '新部落');
  assert.equal(mergedNewClan.currentClanDays, 0);
  assert.equal(mergedNewClan.autoMilestones.some((m) => m.id === 'ms_clan_tenure'), false);
});
