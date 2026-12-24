import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  HERO_DISPLAY_ORDER,
  CWL_LEAGUE_BY_ID,
  normalizeArmyMatchKey,
  buildEquipmentMeta,
  buildWarBenchmarks,
  buildCwlBenchmarks,
  buildLegendLeaderboard,
  mergeGlobalMetaWithFallback
} from '../scripts/sync-global-meta.mjs';

import {
  translateWarLeagueName,
  normalizeGlobalMeta,
  evaluateComboOwnership,
  sortHeroCombos,
  findArmyBattleVariants,
  computeWarBenchmarkDelta,
  compareClanWithCwlBenchmark,
  filterLegendLeaderboard
} from '../web/js/core/global-meta.js';
import {
  SAMPLE_EXPORT_JSON,
  parseVillageExportJson
} from '../web/js/core/village-parser.js?v=20261224-20';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ============================================================================
// 1. scripts/sync-global-meta.mjs 数据清洗与聚合测试
// ============================================================================

test('buildEquipmentMeta: aggregates multi-army hero dual-combos, pets, variants and hero display order', () => {
  const battleStats = {
    date: '2026-12-22',
    totalAttacks: 1000,
    totalPlayers: 200,
    stars: [20, 80, 500, 400],
    totalDestruction: 89500,
    armies: [
      {
        name: 'Meteor Golem Smash',
        usageCount: 600,
        stars: [10, 40, 300, 250],
        totalDestruction: 54000,
        heroes: [
          {
            id: 4, // 闰土
            name: 'Royal Champion',
            usageCount: 550,
            stars: [10, 40, 275, 225],
            totalDestruction: 49500,
            equipmentSets: [
              {
                // 故意倒序传入 [40, 13]，验证会按 id 升序归一化为 13+40 与第二流派合并
                equipments: [
                  { id: 40, name: 'Electro Boots' },
                  { id: 13, name: 'Rocket Spear' }
                ],
                usageCount: 300,
                playerCount: 80,
                stars: [0, 20, 130, 150],
                totalDestruction: 27600
              },
              {
                equipments: [
                  { id: 12, name: 'Haste Vial' },
                  { id: 40, name: 'Electro Boots' }
                ],
                usageCount: 150,
                playerCount: 40,
                stars: [5, 15, 80, 50],
                totalDestruction: 13200
              }
            ],
            pets: [
              { id: 10, name: 'Spirit Fox', usageCount: 400, playerCount: 100, stars: [5, 20, 175, 200], totalDestruction: 36800 },
              { id: 4, name: 'Phoenix', usageCount: 100, playerCount: 30, stars: [5, 10, 60, 25], totalDestruction: 8600 }
            ]
          },
          {
            id: 2, // 咏王
            name: 'Grand Warden',
            usageCount: 600,
            stars: [10, 40, 300, 250],
            totalDestruction: 54000,
            equipmentSets: [
              {
                equipments: [
                  { id: 4, name: 'Eternal Tome' },
                  { id: 19, name: 'Heroic Torch' }
                ],
                usageCount: 400,
                playerCount: 120,
                stars: [5, 25, 210, 160],
                totalDestruction: 36000
              }
            ],
            pets: [
              { id: 16, name: 'Sneezy', usageCount: 350, playerCount: 95, stars: [5, 20, 175, 150], totalDestruction: 31500 }
            ]
          }
        ]
      },
      {
        name: 'Root Rider Valkyrie',
        usageCount: 400,
        stars: [10, 40, 200, 150],
        totalDestruction: 35500,
        heroes: [
          {
            // 通过英文名解析 heroId（省略 id 字段）
            name: 'Royal Champion',
            usageCount: 350,
            stars: [5, 35, 170, 140],
            totalDestruction: 31500,
            equipmentSets: [
              {
                // 与上一流派 40+13 顺序相反，应合并为同一组合
                equipments: [
                  { id: 13, name: 'Rocket Spear' },
                  { id: 40, name: 'Electro Boots' }
                ],
                usageCount: 200,
                playerCount: 50,
                stars: [0, 10, 90, 100],
                totalDestruction: 18400
              },
              {
                // 低于 5 场样本应被过滤
                equipments: [{ id: 6, name: 'Seeking Shield' }, { id: 7, name: 'Royal Gem' }],
                usageCount: 3,
                playerCount: 1,
                stars: [0, 0, 0, 3],
                totalDestruction: 300
              }
            ],
            pets: [
              { id: 10, name: 'Spirit Fox', usageCount: 250, playerCount: 70, stars: [0, 15, 115, 120], totalDestruction: 23000 },
              // 低于 10 场战宠应被过滤
              { id: 0, name: 'L.A.S.S.I', usageCount: 4, playerCount: 2, stars: [0, 0, 1, 3], totalDestruction: 380 }
            ]
          }
        ]
      },
      {
        // 场次 < 150 的小众流派不应出现在 armyVariants 中，但仍计入英雄总榜
        name: 'Tiny Niche Army',
        usageCount: 80,
        stars: [0, 10, 40, 30],
        totalDestruction: 7000,
        heroes: [
          {
            id: 2,
            usageCount: 80,
            stars: [0, 10, 40, 30],
            totalDestruction: 7000,
            equipmentSets: [
              {
                equipments: [{ id: 22, name: 'Fireball' }, { id: 24, name: 'Rage Gem' }],
                usageCount: 60,
                playerCount: 15,
                stars: [0, 5, 25, 30],
                totalDestruction: 5400
              }
            ],
            pets: []
          }
        ]
      }
    ]
  };

  const armiesHeroes = [
    { id: 2, percentage: 99.84 },
    { name: 'Royal Champion', percentage: 91.26 }
  ];

  const meta = buildEquipmentMeta(battleStats, armiesHeroes);
  assert.ok(meta);
  assert.equal(meta.source, 'War Report');
  assert.equal(meta.date, '2026-12-22');
  assert.equal(meta.totalAttacks, 1000);
  assert.equal(meta.totalPlayers, 200);
  assert.equal(meta.overallThreeStarRate, 40);
  assert.equal(meta.overallAvgStars, 2.28);
  assert.equal(meta.overallAvgDestruction, 89.5);

  // 英雄展示顺序严格遵循 HERO_DISPLAY_ORDER（咏王 id=2 在闰土 id=4 之前）
  assert.deepEqual(meta.heroes.map((h) => h.heroId), [2, 4]);
  assert.ok(HERO_DISPLAY_ORDER.indexOf(2) < HERO_DISPLAY_ORDER.indexOf(4));

  const warden = meta.heroes[0];
  assert.equal(warden.heroName, '咏王');
  assert.equal(warden.totalAttacks, 680);
  assert.equal(warden.popularArmyUsageRate, 99.8);
  assert.equal(warden.combos.length, 2);

  const rc = meta.heroes[1];
  assert.equal(rc.heroName, '闰土');
  assert.equal(rc.totalAttacks, 900);
  assert.equal(rc.popularArmyUsageRate, 91.3);

  // 跨流派聚合 13+40 组合：300 + 200 = 500 场，三星 150 + 100 = 250 -> 50%
  const mergedCombo = rc.combos.find((c) => c.ids.join('+') === '13+40');
  assert.ok(mergedCombo);
  assert.equal(mergedCombo.attacks, 500);
  assert.equal(mergedCombo.playerCount, 130);
  assert.equal(mergedCombo.threeStarRate, 50);
  assert.equal(mergedCombo.usageRate, 55.6);
  assert.deepEqual(
    mergedCombo.equipments.map((e) => ({ name: e.name, key: e.key })),
    [
      { name: '火箭长矛', key: 'rocket_spear' },
      { name: '电靴', key: 'electro_boots' }
    ]
  );

  // 仅 3 场的冷门组合被过滤
  assert.equal(rc.combos.some((c) => c.ids.join('+') === '6+7'), false);

  // 跨流派聚合灵狐战宠：400 + 250 = 650 场；4 场的莱希被过滤
  assert.equal(rc.pets[0].name, '灵狐');
  assert.equal(rc.pets[0].attacks, 650);
  assert.equal(rc.pets.some((p) => p.id === 0), false);

  // 流派变种仅保留 >= 150 场的主流流派，不包含 Tiny Niche Army
  const variantKeys = Object.keys(meta.armyVariants);
  assert.deepEqual(variantKeys, ['meteor golem smash', 'root rider valkyrie']);
  assert.equal(meta.armyVariants['meteor golem smash'].heroes[0].heroId, 2);
  assert.equal(meta.armyVariants['meteor golem smash'].heroes[1].topCombos.length, 2);
});

test('buildEquipmentMeta: handles null/empty inputs, zero attacks, and unknown IDs safely without NaN', () => {
  assert.equal(buildEquipmentMeta(null), null);
  assert.equal(buildEquipmentMeta({}), null);
  assert.equal(buildEquipmentMeta({ armies: [] }), null);
  assert.equal(normalizeArmyMatchKey('  P.E.K.K.A — Titan Squad!  '), 'p e k k a titan squad');

  // 零总场次返回 null（防止上游空聚合覆盖有效旧缓存）
  const zeroStats = {
    date: '',
    totalAttacks: 0,
    totalPlayers: 0,
    stars: [0, 0, 0, 0],
    totalDestruction: 0,
    armies: [
      {
        name: 'Zero Army',
        usageCount: 0,
        heroes: [
          {
            id: 0,
            usageCount: 0,
            stars: [0, 0, 0, 0],
            totalDestruction: 0,
            equipmentSets: [
              { equipments: [{ id: 999 }], usageCount: 0, stars: [0, 0, 0, 0], totalDestruction: 0 }
            ],
            pets: [{ id: 888, usageCount: 0, stars: [0, 0, 0, 0], totalDestruction: 0 }]
          }
        ]
      }
    ]
  };
  assert.equal(buildEquipmentMeta(zeroStats), null);

  // 有效总场次 + 某英雄 0 场次 & 未知装备/战宠 ID 兜底：不产生 NaN / Infinity
  const sparseRes = buildEquipmentMeta({ ...zeroStats, totalAttacks: 100 });
  assert.ok(sparseRes);
  assert.equal(sparseRes.overallThreeStarRate, 0);
  assert.equal(sparseRes.overallAvgStars, 0);
  assert.equal(sparseRes.overallAvgDestruction, 0);
  assert.equal(sparseRes.heroes.length, 1);
  assert.equal(sparseRes.heroes[0].usageRate, 0);
  assert.equal(sparseRes.heroes[0].threeStarRate, 0);
  assert.equal(sparseRes.heroes[0].combos.length, 0);
  assert.equal(sparseRes.heroes[0].pets.length, 0);
  assert.deepEqual(sparseRes.armyVariants, {});

  // 当有效组合 >= 4 个达到 20 场时，自动启用 20 场门槛过滤 5~19 场噪音
  const thresholdStats = {
    totalAttacks: 500,
    armies: [
      {
        name: 'Threshold Test',
        usageCount: 500,
        heroes: [
          {
            id: 1,
            usageCount: 500,
            stars: [0, 0, 300, 200],
            totalDestruction: 45000,
            equipmentSets: [
              { equipments: [{ id: 39 }, { id: 48 }], usageCount: 120, stars: [0, 0, 60, 60], totalDestruction: 11000 },
              { equipments: [{ id: 15 }, { id: 39 }], usageCount: 100, stars: [0, 0, 50, 50], totalDestruction: 9000 },
              { equipments: [{ id: 17 }, { id: 20 }], usageCount: 80, stars: [0, 0, 40, 40], totalDestruction: 7200 },
              { equipments: [{ id: 3 }, { id: 17 }], usageCount: 40, stars: [0, 0, 20, 20], totalDestruction: 3600 },
              // 仅 12 场：因已有 4 个 >=20 场组合，应被 20 场门槛过滤
              { equipments: [{ id: 2 }, { id: 3 }], usageCount: 12, stars: [0, 0, 0, 12], totalDestruction: 1200 }
            ],
            pets: []
          }
        ]
      }
    ]
  };
  const thresholdRes = buildEquipmentMeta(thresholdStats);
  assert.equal(thresholdRes.heroes[0].combos.length, 4);
  assert.equal(thresholdRes.heroes[0].combos.some((c) => c.attacks === 12), false);
});

test('buildWarBenchmarks: selects latest period, computes 3-star rate, and ignores invalid TH/zero attacks', () => {
  assert.equal(buildWarBenchmarks(null), null);
  assert.equal(buildWarBenchmarks({ items: [] }), null);
  assert.equal(buildWarBenchmarks({ items: [{ period: '', townHall: 18, attacks: 100 }] }), null);

  const raw = {
    items: [
      // 旧期数据应被忽略
      {
        period: '2026-10-01',
        townHall: 18,
        attacks: 1000,
        stars: [{ stars: 3, count: 900 }],
        averageStars: 2.9,
        averageDestruction: 98.1,
        averageDuration: 110
      },
      // 最新期正常 TH18 与 TH17
      {
        period: '2026-12-01',
        townHall: 18,
        attacks: 2000,
        stars: [
          { stars: 0, count: 40 },
          { stars: 1, count: 160 },
          { stars: 2, count: 950 },
          { stars: 3, count: 850 }
        ],
        averageStars: 2.305,
        averageDestruction: 89.44,
        averageDuration: 134.6
      },
      {
        period: '2026-12-01',
        townHall: 17,
        attacks: 500,
        stars: [
          { stars: 2, count: 500 },
          { stars: 3, count: 0 }
        ], // 明确 3 星计数为 0 -> 0%
        averageStars: 2.0,
        averageDestruction: 81.2,
        averageDuration: 141.2
      },
      {
        period: '2026-12-01',
        townHall: 15,
        attacks: 500,
        stars: [{ stars: 2, count: 500 }], // 缺失 3 星项 -> 应被拒绝，避免误写 0%
        averageStars: 2.0,
        averageDestruction: 81.2,
        averageDuration: 141.2
      },
      // 上游 count 为 null / '' / ' ' / false / -1 / >attacks 均必须跳过，绝不误算成 0%
      { period: '2026-12-01', townHall: 14, attacks: 500, stars: [{ stars: 3, count: null }] },
      { period: '2026-12-01', townHall: 13, attacks: 500, stars: [{ stars: 3, count: '' }] },
      { period: '2026-12-01', townHall: 12, attacks: 500, stars: [{ stars: 3, count: '   ' }] },
      { period: '2026-12-01', townHall: 11, attacks: 500, stars: [{ stars: 3, count: false }] },
      { period: '2026-12-01', townHall: 10, attacks: 500, stars: [{ stars: 3, count: -1 }] },
      { period: '2026-12-01', townHall: 9, attacks: 500, stars: [{ stars: 3, count: 501 }] },
      // 非法低本 / 超高本 / 零场次应被忽略
      { period: '2026-12-01', townHall: 8, attacks: 100, stars: [{ stars: 3, count: 80 }] },
      { period: '2026-12-01', townHall: 26, attacks: 100, stars: [{ stars: 3, count: 80 }] },
      { period: '2026-12-01', townHall: 16, attacks: 0, stars: [{ stars: 3, count: 0 }] }
    ]
  };

  const bench = buildWarBenchmarks(raw);
  assert.ok(bench);
  assert.equal(bench.source, 'ClashKing');
  assert.equal(bench.period, '2026-12-01');
  assert.deepEqual(Object.keys(bench.byTownHall).sort(), ['17', '18']);

  assert.deepEqual(bench.byTownHall['18'], {
    townHall: 18,
    attacks: 2000,
    threeStarRate: 42.5,
    avgStars: 2.31,
    avgDestruction: 89.4,
    avgDurationSec: 135
  });
  assert.equal(bench.byTownHall['17'].threeStarRate, 0);
});

test('buildCwlBenchmarks: supports all 22 leagues (incl. Titan/Legend), 15v15 & 30v30, and filters invalid rows', () => {
  assert.equal(buildCwlBenchmarks(null), null);
  assert.equal(buildCwlBenchmarks({ items: [] }), null);

  // 验证 22 段位常量完整性（含 48000019~48000022 泰坦三~传奇联赛）
  assert.equal(Object.keys(CWL_LEAGUE_BY_ID).length, 22);
  assert.equal(CWL_LEAGUE_BY_ID[48000019].nameZh, '泰坦三');
  assert.equal(CWL_LEAGUE_BY_ID[48000020].nameZh, '泰坦二');
  assert.equal(CWL_LEAGUE_BY_ID[48000021].nameZh, '泰坦一');
  assert.equal(CWL_LEAGUE_BY_ID[48000022].nameZh, '传奇联赛');

  const items = [];
  for (let id = 48000001; id <= 48000022; id++) {
    items.push({
      leagueId: id,
      warSize: 15,
      clanCount: 100 + (id - 48000000),
      townHallDistribution: [
        { level: 18, count: 800 },
        { level: 17, count: 200 }
      ]
    });
    // 冠军二及以下带 30v30，模拟真实双模式
    if (id <= 48000017) {
      items.push({
        leagueId: id,
        warSize: 30,
        clanCount: 50,
        townHallDistribution: [
          { level: 18, count: 600 },
          { level: 17, count: 400 }
        ]
      });
    }
  }
  // 混入非法 warSize、零分布，验证被剔除
  items.push({ leagueId: 48000015, warSize: 20, clanCount: 10, townHallDistribution: [{ level: 18, count: 100 }] });
  items.push({ leagueId: 48000015, warSize: 15, clanCount: 10, townHallDistribution: [] });

  const res = buildCwlBenchmarks({
    season: '2026-11',
    clanCount: 250000,
    registeredPlayerCount: 4800000,
    items
  });

  assert.ok(res);
  assert.equal(res.season, '2026-11');
  assert.equal(res.maxObservedTh, 18);
  assert.equal(res.leagues.length, 22 + 17);

  // 排序：leagueId 降序，同 leagueId 内 15v15 在 30v30 之前
  assert.equal(res.leagues[0].leagueId, 48000022);
  assert.equal(res.leagues[0].nameZh, '传奇联赛');
  assert.equal(res.leagues[0].warSize, 15);
  assert.deepEqual(res.leagues[0].avgLineup[0], { th: 18, sharePct: 80, avgCount: 12 });
  assert.deepEqual(res.leagues[0].avgLineup[1], { th: 17, sharePct: 20, avgCount: 3 });

  const titan3 = res.leagues.find((l) => l.leagueId === 48000019);
  assert.equal(titan3.nameEn, 'Titan League III');
  assert.equal(titan3.nameZh, '泰坦三');

  const champ2Entries = res.leagues.filter((l) => l.leagueId === 48000017);
  assert.deepEqual(champ2Entries.map((l) => l.warSize), [15, 30]);
  assert.equal(champ2Entries[1].avgLineup[0].avgCount, 18); // 60% * 30 = 18
  assert.equal(champ2Entries[1].avgLineup[1].avgCount, 12); // 40% * 30 = 12
});

test('buildLegendLeaderboard: trims Top 200 players/clans & Top 24 countries, maps Chinese country names', () => {
  assert.equal(buildLegendLeaderboard([], [], []), null);
  assert.equal(buildLegendLeaderboard(null, null, null), null);

  const playersRaw = Array.from({ length: 215 }, (_, i) => ({
    rank: i + 1,
    previousRank: i + 2,
    tag: ` #p${i + 1} `,
    name: `Player ${i + 1}`,
    trophies: 6500 - i,
    attackWins: 40,
    defenseWins: 5,
    clan: { name: 'Alpha', tag: '#clan1' }
  }));
  // 插入无效项（在 Top 200 内，无 tag 或 0 杯应被过滤）
  playersRaw[5] = { rank: 6, tag: '', name: 'NoTag', trophies: 6400 };
  playersRaw[6] = { rank: 7, tag: '#ZERO', name: 'ZeroTrophy', trophies: 0 };

  const clansRaw = Array.from({ length: 210 }, (_, i) => ({
    rank: i + 1,
    previousRank: i + 1,
    tag: `#c${i + 1}`,
    name: `Clan ${i + 1}`,
    clanPoints: 60000 - i * 10,
    clanLevel: 25,
    members: 50,
    location:
      i === 0
        ? { countryCode: 'cn', name: 'China' }
        : i === 1
          ? { countryCode: 'ZZ', name: 'Neverland' }
          : { countryCode: '', name: '' }
  }));

  const countriesRaw = Array.from({ length: 30 }, (_, i) => ({
    location: i === 0 ? { countryCode: 'CN', name: 'China' } : { countryCode: `X${i}`, name: `Country ${i}` },
    count: 50 - i
  }));

  const lb = buildLegendLeaderboard(playersRaw, clansRaw, countriesRaw);
  assert.ok(lb);
  assert.equal(lb.source, 'War Report');
  assert.equal(lb.players.length, 198); // 200 裁剪后剔除 2 条无效记录
  assert.equal(lb.players[0].tag, '#P1');
  assert.equal(lb.players[0].clanTag, '#CLAN1');

  assert.equal(lb.clans.length, 200);
  assert.equal(lb.clans[0].countryCode, 'CN');
  assert.equal(lb.clans[0].countryName, '中国');
  assert.equal(lb.clans[1].countryName, 'Neverland');
  assert.equal(lb.clans[2].countryName, '国际');

  assert.equal(lb.countries.length, 24);
  assert.equal(lb.countries[0].nameZh, '中国');
  assert.equal(lb.countries[1].nameZh, 'Country 1');
});

test('mergeGlobalMetaWithFallback: preserves previous cache block when single upstream returns null', () => {
  const prev = {
    updatedAt: '2026-12-20T00:00:00.000Z',
    equipmentMeta: { source: 'War Report', heroes: [{ heroId: 2 }] },
    warBenchmarks: { source: 'ClashKing', period: '2026-11-01', byTownHall: { '18': { threeStarRate: 41.2 } } },
    cwlBenchmarks: { source: 'ClashKing', season: '2026-11', leagues: [{ leagueId: 48000015 }] },
    legendLeaderboard: { source: 'War Report', players: [{ tag: '#OLD' }], clans: [], countries: [] }
  };

  // 假设 warBenchmarks 与 legendLeaderboard 拉取失败返回 null，其余两个成功更新
  const next = {
    equipmentMeta: { source: 'War Report', heroes: [{ heroId: 2 }, { heroId: 0 }] },
    warBenchmarks: null,
    cwlBenchmarks: { source: 'ClashKing', season: '2026-12', leagues: [{ leagueId: 48000022 }] },
    legendLeaderboard: null
  };

  const merged = mergeGlobalMetaWithFallback(prev, next, '2026-12-24T08:00:00.000Z');
  assert.equal(merged.updatedAt, '2026-12-24T08:00:00.000Z');
  assert.equal(merged.equipmentMeta.heroes.length, 2);
  assert.deepEqual(merged.warBenchmarks, prev.warBenchmarks);
  assert.equal(merged.cwlBenchmarks.season, '2026-12');
  assert.deepEqual(merged.legendLeaderboard, prev.legendLeaderboard);

  // 传奇榜 3 个子源分别独立保底（仅部落榜成功，玩家与国家失败时绝不清零旧玩家/国家缓存！）
  const prevRich = {
    updatedAt: '2026-12-20T00:00:00.000Z',
    equipmentMeta: prev.equipmentMeta,
    warBenchmarks: prev.warBenchmarks,
    cwlBenchmarks: prev.cwlBenchmarks,
    legendLeaderboard: {
      source: 'War Report',
      players: [{ tag: '#P_OLD', name: 'OldP', trophies: 6000 }],
      clans: [{ tag: '#C_OLD', name: 'OldC', clanPoints: 50000 }],
      countries: [{ code: 'CN', nameZh: '中国', count: 12 }]
    }
  };
  const partialLbMerged = mergeGlobalMetaWithFallback(
    prevRich,
    {
      equipmentMeta: null,
      warBenchmarks: null,
      cwlBenchmarks: null,
      legendLeaderboard: {
        source: 'War Report',
        players: [],
        clans: [{ tag: '#C_NEW', name: 'NewC', clanPoints: 55000 }],
        countries: []
      }
    },
    '2026-12-24T10:00:00.000Z'
  );
  assert.equal(partialLbMerged.updatedAt, '2026-12-24T10:00:00.000Z');
  assert.equal(partialLbMerged.legendLeaderboard.players[0].tag, '#P_OLD');
  assert.equal(partialLbMerged.legendLeaderboard.clans[0].tag, '#C_NEW');
  assert.equal(partialLbMerged.legendLeaderboard.countries[0].code, 'CN');

  // 全部上游均失败时保留旧 updatedAt（不伪造新时间戳），空 heroes 对象返回 null 不覆盖旧装备榜
  assert.equal(buildEquipmentMeta({ armies: [{}] }), null);
  const allFailMerged = mergeGlobalMetaWithFallback(
    prevRich,
    { equipmentMeta: null, warBenchmarks: null, cwlBenchmarks: null, legendLeaderboard: null },
    '2026-12-24T11:00:00.000Z'
  );
  assert.equal(allFailMerged.updatedAt, '2026-12-20T00:00:00.000Z');

  // 无旧缓存时，失败块安全保持 null
  const fresh = mergeGlobalMetaWithFallback(null, {
    equipmentMeta: null,
    warBenchmarks: prev.warBenchmarks,
    cwlBenchmarks: null,
    legendLeaderboard: null
  }, '2026-12-24T09:00:00.000Z');
  assert.equal(fresh.equipmentMeta, null);
  assert.deepEqual(fresh.warBenchmarks, prev.warBenchmarks);
  assert.equal(fresh.cwlBenchmarks, null);
  assert.equal(fresh.legendLeaderboard, null);
});

// ============================================================================
// 2. web/js/core/global-meta.js 前端纯逻辑与边界测试
// ============================================================================

test('translateWarLeagueName & normalizeGlobalMeta: handles null/malformed payloads safely', () => {
  assert.equal(translateWarLeagueName('Legend League'), '传奇联赛');
  assert.equal(translateWarLeagueName('Titan League II'), '泰坦二');
  assert.equal(translateWarLeagueName('Unranked'), '未定级');
  assert.equal(translateWarLeagueName(''), '未定级');
  assert.equal(translateWarLeagueName('Custom League'), 'Custom League');

  for (const bad of [null, undefined, [], 'string', 42]) {
    assert.deepEqual(normalizeGlobalMeta(bad), {
      updatedAt: '',
      equipmentMeta: null,
      warBenchmarks: null,
      cwlBenchmarks: null,
      legendLeaderboard: null
    });
  }

  // 畸形子块清洗：空数组/类型错配归 null，负数钳制为 0，非法元素过滤
  const malformed = normalizeGlobalMeta({
    updatedAt: 12345,
    equipmentMeta: {
      totalAttacks: -50,
      totalPlayers: 'NaN',
      heroes: [{ heroId: 2 }, null, 'bad'],
      armyVariants: ['not-an-object']
    },
    warBenchmarks: { byTownHall: [] },
    cwlBenchmarks: { leagues: [] },
    legendLeaderboard: { players: [{ tag: '#A' }], clans: 'invalid', countries: null }
  });
  assert.equal(malformed.updatedAt, '');
  assert.equal(malformed.equipmentMeta.totalAttacks, 0);
  assert.equal(malformed.equipmentMeta.totalPlayers, 0);
  assert.equal(malformed.equipmentMeta.heroes.length, 1);
  assert.deepEqual(malformed.equipmentMeta.armyVariants, {});
  assert.equal(malformed.warBenchmarks, null);
  assert.equal(malformed.cwlBenchmarks, null);
  assert.deepEqual(malformed.legendLeaderboard.players, [{ tag: '#A' }]);
  assert.deepEqual(malformed.legendLeaderboard.clans, []);
  assert.deepEqual(malformed.legendLeaderboard.countries, []);
});

test('evaluateComboOwnership: unknown (unimported) vs missing epics vs zero-epic/ready', () => {
  const doubleEpicCombo = {
    equipments: [
      { id: 13, name: '火箭长矛', key: 'rocket_spear' },
      { id: 40, name: '电靴', key: 'electro_boots' }
    ]
  };
  const zeroEpicCombo = {
    equipments: [
      { id: 4, name: '永恒书卷', key: null },
      { id: 5, name: '生命宝石', key: null }
    ]
  };

  // 未导入村庄且无官方玩家装备数据 -> unknown
  const unimported = evaluateComboOwnership(doubleEpicCombo, null, null);
  assert.equal(unimported.status, 'unknown');
  assert.equal(unimported.label, '');
  assert.equal(unimported.epicCount, 2);

  // 空装备组合 -> unknown
  assert.equal(evaluateComboOwnership({ equipments: [] }, { importedAt: '2026-12-24' }).status, 'unknown');

  // 缺 1 件史诗 -> missing
  const missingOne = evaluateComboOwnership(doubleEpicCombo, {
    importedAt: '2026-12-24T00:00:00Z',
    missingItems: ['electro_boots']
  });
  assert.equal(missingOne.status, 'missing');
  assert.equal(missingOne.label, '缺：电靴');
  assert.deepEqual(missingOne.missingNames, ['电靴']);

  // 缺 2 件史诗 -> missing 且斜杠拼接
  const missingBoth = evaluateComboOwnership(doubleEpicCombo, {
    missingItems: ['rocket_spear', 'electro_boots']
  });
  assert.equal(missingBoth.status, 'missing');
  assert.equal(missingBoth.label, '缺：火箭长矛 / 电靴');
  assert.deepEqual(missingBoth.missingNames, ['火箭长矛', '电靴']);

  // 齐装（档案已导入且两件史诗均在 readyEpics 中）-> ready「✓ 已配齐」
  const allReady = evaluateComboOwnership(doubleEpicCombo, {
    importedAt: '2026-12-24T00:00:00Z',
    readyEpics: ['rocket_spear', 'electro_boots'],
    missingItems: ['fireball']
  });
  assert.equal(allReady.status, 'ready');
  assert.equal(allReady.label, '✓ 已配齐');
  assert.equal(allReady.epicCount, 2);

  // 仅导入但未持有该两件史诗（无 readyEpics 证据）-> unknown，禁止误报已配齐
  const unverifiedEpic = evaluateComboOwnership(doubleEpicCombo, {
    importedAt: '2026-12-24T00:00:00Z',
    readyEpics: ['fireball'],
    missingItems: []
  });
  assert.equal(unverifiedEpic.status, 'unknown');

  // 零史诗（全普通装备）-> ready「✓ 零史诗可用」
  const zeroEpicReady = evaluateComboOwnership(zeroEpicCombo, {
    readyEpics: ['fireball'],
    missingItems: ['electro_boots']
  });
  assert.equal(zeroEpicReady.status, 'ready');
  assert.equal(zeroEpicReady.label, '✓ 零史诗可用');
  assert.equal(zeroEpicReady.epicCount, 0);

  // 神话装备暴风雪战斧（ID 63）：未持有时必须标 missing，绝不能误报「零史诗可用」
  const mythicAxeCombo = {
    equipments: [
      { id: 8, name: '地震靴', rarity: 'common' },
      { id: 63, name: '暴风雪战斧', nameEn: 'Blizzard Axe', rarity: 'legendary', key: 'blizzard_axe' }
    ]
  };
  const missingMythicOfficial = evaluateComboOwnership(mythicAxeCombo, null, {
    equipment: [{ name: 'Electro Boots', level: 27 }]
  });
  assert.equal(missingMythicOfficial.status, 'missing');
  assert.equal(missingMythicOfficial.label, '缺：暴风雪战斧');

  // 官方快照使用 equipment[] 字段：仅持有一件电靴、缺火箭长矛 -> missing；两件都持有 -> ready
  const partialOfficial = evaluateComboOwnership(doubleEpicCombo, null, {
    equipment: [{ name: 'Electro Boots', level: 27 }]
  });
  assert.equal(partialOfficial.status, 'missing');
  assert.equal(partialOfficial.label, '缺：火箭长矛');

  const fullOfficial = evaluateComboOwnership(doubleEpicCombo, null, {
    equipment: [
      { name: 'Electro Boots', level: 27 },
      { name: 'Rocket Spear', level: 24 }
    ]
  });
  assert.equal(fullOfficial.status, 'ready');
  assert.equal(fullOfficial.label, '✓ 已配齐');

  // 真实链路回归：parseVillageExportJson(SAMPLE_EXPORT_JSON) 输出对象数组 readyEpics + unknownNewEquipments
  const parsedSample = parseVillageExportJson(SAMPLE_EXPORT_JSON);
  const sampleProfile = {
    importedAt: Date.now(),
    missingItems: parsedSample.missingEquipments || [],
    readyEpics: parsedSample.readyEpics || [],
    unknownNewEquipments: parsedSample.unknownNewEquipments || []
  };
  const sampleRcRes = evaluateComboOwnership(doubleEpicCombo, sampleProfile, null);
  assert.equal(sampleRcRes.status, 'ready');
  assert.equal(sampleRcRes.label, '✓ 已配齐');

  const sampleMythicRes = evaluateComboOwnership(mythicAxeCombo, sampleProfile, null);
  assert.equal(sampleMythicRes.status, 'ready');
  assert.equal(sampleMythicRes.label, '✓ 已配齐');

  // 若完整导出村庄中不含暴风雪战斧（unknownNewEquipments 为空），必须明确标缺而非 unknown 或零史诗
  const noMythicSampleProfile = { ...sampleProfile, unknownNewEquipments: [] };
  const sampleNoMythicRes = evaluateComboOwnership(mythicAxeCombo, noMythicSampleProfile, null);
  assert.equal(sampleNoMythicRes.status, 'missing');
  assert.equal(sampleNoMythicRes.label, '缺：暴风雪战斧');
});

test('sortHeroCombos: usage sort & threeStar reliable-sample threshold (>=200 attacks or exact >=1% usage)', () => {
  const combos = [
    { id: 'niche_100pct', attacks: 5, usageRate: 0.1, rawUsageRate: 0.05, threeStarRate: 100 },
    { id: 'niche_round_bypass', attacks: 96, usageRate: 1.0, rawUsageRate: 0.96, threeStarRate: 95 },
    { id: 'niche_80pct', attacks: 99, usageRate: 1.0, rawUsageRate: 0.99, threeStarRate: 80 },
    { id: 'reliable_by_attacks', attacks: 200, usageRate: 0.4, rawUsageRate: 0.4, threeStarRate: 44.5 },
    { id: 'reliable_by_usage', attacks: 120, usageRate: 1.2, rawUsageRate: 1.2, threeStarRate: 48.2 },
    { id: 'mainstream', attacks: 5000, usageRate: 52.0, rawUsageRate: 52.0, threeStarRate: 44.5 }
  ];

  // 不修改原数组
  const originalOrder = combos.map((c) => c.id);

  // 按热门度（usage）排序：严格按 attacks 降序
  const byUsage = sortHeroCombos(combos, 'usage', 10000);
  assert.deepEqual(
    byUsage.map((c) => c.id),
    ['mainstream', 'reliable_by_attacks', 'reliable_by_usage', 'niche_80pct', 'niche_round_bypass', 'niche_100pct']
  );

  // 按三星率（threeStar）排序（total=10000）：
  // 96 场虽然展示 usageRate=1.0%，但真实 96/10000=0.96% < 1% 且 < 200 场，绝不能绕过可信门槛占榜首！
  const byThreeStar = sortHeroCombos(combos, 'threeStar', 10000);
  assert.deepEqual(
    byThreeStar.map((c) => c.id),
    ['reliable_by_usage', 'mainstream', 'reliable_by_attacks', 'niche_100pct', 'niche_round_bypass', 'niche_80pct']
  );

  assert.deepEqual(combos.map((c) => c.id), originalOrder);
  assert.deepEqual(sortHeroCombos(null, 'threeStar'), []);
});

test('findArmyBattleVariants: matches exact English names and Chinese titles without cross-matching support troops', () => {
  const equipmentMeta = {
    armyVariants: {
      'p e k k a titan squad': { nameEn: 'P.E.K.K.A Titan Squad', attacks: 900 },
      'balloon squad': { nameEn: 'Balloon Squad', attacks: 1800 },
      'dragons squad': { nameEn: 'Dragons Squad', attacks: 700 },
      'miner squad': { nameEn: 'Miner Squad', attacks: 500 },
      'hog rider squad': { nameEn: 'Hog Rider Squad', attacks: 520 },
      'electro dragon': { nameEn: 'Electro Dragon', attacks: 600 },
      'rocket balloon': { nameEn: 'Rocket Balloon', attacks: 420 },
      'barch squad': { nameEn: 'Barch Squad', attacks: 310 },
      'ruin witch thrower': { nameEn: 'Ruin Witch Thrower', attacks: 280 },
      thrower: { nameEn: 'Thrower', attacks: 410 },
      'meteor golem': { nameEn: 'Meteor Golem', attacks: 1200 },
      'super yeti': { nameEn: 'Super Yeti', attacks: 800 },
      'root rider': { nameEn: 'Root Rider', attacks: 1500 }
    }
  };

  // 1. 英文名（含标点大小写差异）精确匹配
  assert.equal(
    findArmyBattleVariants({ rawName: 'P.E.K.K.A Titan Squad' }, equipmentMeta)?.nameEn,
    'P.E.K.K.A Titan Squad'
  );
  assert.equal(
    findArmyBattleVariants({ sourceName: 'ROOT RIDER!' }, equipmentMeta)?.nameEn,
    'Root Rider'
  );

  // 2. 回归 I-03：带气球清边/野猪辅助兵种的真实流派绝不串流派！
  assert.equal(
    findArmyBattleVariants(
      { title: 'TH19 全服热门 · 飞龙小队流（4.5%登场）', troops: [{ name: '气球兵' }, { name: '飞龙小队' }] },
      equipmentMeta
    )?.nameEn,
    'Dragons Squad'
  );
  assert.equal(
    findArmyBattleVariants(
      { title: 'TH19 全服热门 · 矿工小队流（3.5%登场）', troops: [{ name: '野猪小队' }, { name: '矿工小队' }] },
      equipmentMeta
    )?.nameEn,
    'Miner Squad'
  );
  assert.equal(
    findArmyBattleVariants(
      { title: 'TH19 全服热门 · 雷电飞龙流（0.5%登场）', troops: [{ name: '气球兵' }, { name: '雷电飞龙' }] },
      equipmentMeta
    )?.nameEn,
    'Electro Dragon'
  );
  assert.equal(
    findArmyBattleVariants({ title: 'TH19 全服热门 · 火箭气球流' }, equipmentMeta)?.nameEn,
    'Rocket Balloon'
  );
  assert.equal(
    findArmyBattleVariants({ title: 'TH19 全服热门 · 蛮弓小队流' }, equipmentMeta)?.nameEn,
    'Barch Squad'
  );
  assert.equal(
    findArmyBattleVariants({ title: 'TH19 全服热门 · 遗迹女巫投矛手流' }, equipmentMeta)?.nameEn,
    'Ruin Witch Thrower'
  );
  assert.equal(
    findArmyBattleVariants({ title: 'TH19 流星石人强推流' }, equipmentMeta)?.nameEn,
    'Meteor Golem'
  );
  assert.equal(
    findArmyBattleVariants({ title: '稳健超级雪怪飞艇流' }, equipmentMeta)?.nameEn,
    'Super Yeti'
  );

  // 3. 无法确认流派时返回 null（宁可隐藏也不靠辅助兵种乱推）
  assert.equal(
    findArmyBattleVariants({ title: '部落战一字划', troops: [{ name: '气球兵' }] }, equipmentMeta),
    null
  );
  assert.equal(findArmyBattleVariants({ title: '纯哥布林打资源' }, equipmentMeta), null);
  assert.equal(findArmyBattleVariants(null, equipmentMeta), null);
  assert.equal(findArmyBattleVariants({ title: '流星石人' }, { armyVariants: {} }), null);
});

test('computeWarBenchmarkDelta: positive/negative/neutral/zero/no-player-rate and low-TH boundaries', () => {
  const warBenchmarks = {
    period: '2026-12-01',
    byTownHall: {
      '18': { townHall: 18, attacks: 50000, threeStarRate: 42.5, avgStars: 2.31, avgDestruction: 89.4 },
      '9': { townHall: 9, attacks: 10000, threeStarRate: 55.0, avgStars: 2.45, avgDestruction: 91.0 }
    }
  };

  // 正差值（>= +2 -> pos）
  const pos = computeWarBenchmarkDelta(47.8, 18, warBenchmarks);
  assert.equal(pos.tone, 'pos');
  assert.equal(pos.delta, 5.3);
  assert.equal(pos.signedDelta, '+5.3%');
  assert.equal(pos.period, '2026-12');
  assert.match(pos.detailLabel, /领先全服 \+5\.3%/);

  // 精确边界 +2.0 -> pos
  assert.equal(computeWarBenchmarkDelta(44.5, 18, warBenchmarks).tone, 'pos');

  // 负差值（<= -2 -> neg）
  const neg = computeWarBenchmarkDelta(35.0, 18, warBenchmarks);
  assert.equal(neg.tone, 'neg');
  assert.equal(neg.delta, -7.5);
  assert.equal(neg.signedDelta, '-7.5%');
  assert.match(neg.detailLabel, /低于全服 -7\.5%/);

  // 精确边界 -2.0 -> neg
  assert.equal(computeWarBenchmarkDelta(40.5, 18, warBenchmarks).tone, 'neg');

  // 持平（-1.9 ~ +1.9 -> neutral）
  const neutral = computeWarBenchmarkDelta(43.2, 18, warBenchmarks);
  assert.equal(neutral.tone, 'neutral');
  assert.equal(neutral.delta, 0.7);
  assert.match(neutral.detailLabel, /持平全服 \+0\.7%/);

  // 零值不回退为“无玩家数据”：tripleRate=0 必须计算 -42.5% 而不是退回 benchmark-only
  const zeroRate = computeWarBenchmarkDelta(0, 18, warBenchmarks);
  assert.equal(zeroRate.delta, -42.5);
  assert.equal(zeroRate.tone, 'neg');
  assert.equal(zeroRate.signedDelta, '-42.5%');

  // 无玩家三星率（null / undefined / '' / ' ' / NaN）仅显全服基准线
  for (const emptyVal of [null, undefined, '', '   ', Number.NaN]) {
    const onlyBench = computeWarBenchmarkDelta(emptyVal, 18, warBenchmarks);
    assert.equal(onlyBench.delta, null);
    assert.equal(onlyBench.tone, 'neutral');
    assert.equal(onlyBench.shortLabel, 'TH18全服均线 42.5%');
  }

  // 基准值自身为 null / '' / ' ' / 负数 / >100 时必须返回 null；基准为真实 0% 时保留有效计算
  assert.equal(
    computeWarBenchmarkDelta(20, 18, { period: '2026-12-01', byTownHall: { '18': { threeStarRate: null } } }),
    null
  );
  assert.equal(
    computeWarBenchmarkDelta(20, 18, { period: '2026-12-01', byTownHall: { '18': { threeStarRate: '' } } }),
    null
  );
  assert.equal(
    computeWarBenchmarkDelta(20, 18, { period: '2026-12-01', byTownHall: { '18': { threeStarRate: '   ' } } }),
    null
  );
  assert.equal(
    computeWarBenchmarkDelta(20, 18, { period: '2026-12-01', byTownHall: { '18': { threeStarRate: -2 } } }),
    null
  );
  assert.equal(
    computeWarBenchmarkDelta(20, 18, { period: '2026-12-01', byTownHall: { '18': { threeStarRate: 101 } } }),
    null
  );
  const zeroBench = computeWarBenchmarkDelta(20, 18, {
    period: '2026-12-01',
    byTownHall: { '18': { threeStarRate: 0 } }
  });
  assert.equal(zeroBench.delta, 20);
  assert.equal(zeroBench.tone, 'pos');

  // 低本边界：TH9 合法，TH8 / 非整数 / 缺失 TH 返回 null
  assert.equal(computeWarBenchmarkDelta(60, 9, warBenchmarks).tone, 'pos');
  assert.equal(computeWarBenchmarkDelta(60, 8, warBenchmarks), null);
  assert.equal(computeWarBenchmarkDelta(60, 18.5, warBenchmarks), null);
  assert.equal(computeWarBenchmarkDelta(60, 19, warBenchmarks), null);
  assert.equal(computeWarBenchmarkDelta(60, 18, null), null);
});

test('compareClanWithCwlBenchmark: TH19 transitional season merges into TH18+, 15v15 vs 30v30, under-manned clan', () => {
  const cwlBenchmarks = {
    season: '2026-11',
    maxObservedTh: 18,
    leagues: [
      {
        leagueId: 48000018,
        nameEn: 'Champion League I',
        nameZh: '冠军一',
        warSize: 15,
        clanCount: 400,
        avgLineup: [
          { th: 18, sharePct: 93.3, avgCount: 14.0 },
          { th: 17, sharePct: 6.7, avgCount: 1.0 }
        ]
      },
      {
        leagueId: 48000015,
        nameEn: 'Master League I',
        nameZh: '大师一',
        warSize: 15,
        clanCount: 2500,
        avgLineup: [
          { th: 18, sharePct: 60.0, avgCount: 9.0 },
          { th: 17, sharePct: 26.7, avgCount: 4.0 },
          { th: 16, sharePct: 13.3, avgCount: 2.0 }
        ]
      },
      {
        leagueId: 48000015,
        nameEn: 'Master League I',
        nameZh: '大师一',
        warSize: 30,
        clanCount: 1200,
        avgLineup: [
          { th: 18, sharePct: 40.0, avgCount: 12.0 },
          { th: 17, sharePct: 30.0, avgCount: 9.0 },
          { th: 16, sharePct: 20.0, avgCount: 6.0 }
        ]
      }
    ]
  };

  assert.equal(compareClanWithCwlBenchmark({}, null), null);
  assert.equal(compareClanWithCwlBenchmark({}, { leagues: [] }), null);

  // 1. 过渡季 TH19 合并进 TH18+ 档（不能被漏掉或误判为 0！）
  const th19Clan = {
    warLeague: 'Master League I',
    members: [
      ...Array.from({ length: 6 }, () => ({ townHallLevel: 19 })),
      ...Array.from({ length: 7 }, () => ({ townhallLevel: 18 })),
      ...Array.from({ length: 2 }, () => ({ th: 17 })),
      ...Array.from({ length: 15 }, () => ({ townHallLevel: 16 }))
    ]
  };

  const res15 = compareClanWithCwlBenchmark(th19Clan, cwlBenchmarks, { warSize: 15 });
  assert.ok(res15);
  assert.equal(res15.leagueId, 48000015);
  assert.equal(res15.warSize, 15);
  assert.equal(res15.has30v30, true);
  assert.equal(res15.clanHasHigherThanObserved, true);
  assert.equal(res15.topBucketTh, 18);
  assert.equal(res15.rows[0].label, 'TH18+');
  assert.equal(res15.rows[0].clanCount, 13); // 6 个 TH19 + 7 个 TH18 合并计入顶本档
  assert.equal(res15.rows[0].benchAvgCount, 9);
  assert.equal(res15.rows[0].diff, 4);
  assert.equal(res15.rows[1].clanCount, 2);
  assert.equal(res15.tone, 'emerald');
  assert.match(res15.verdict, /具备冲段实力/);

  // 2. 切换 30v30 模式：纳入后 15 名 TH16 成员，均本下降
  const res30 = compareClanWithCwlBenchmark(th19Clan, cwlBenchmarks, { warSize: 30 });
  assert.equal(res30.warSize, 30);
  assert.equal(res30.lineupCount, 30);
  assert.equal(res30.rows[0].label, 'TH18+');
  assert.equal(res30.rows[0].clanCount, 13);
  assert.equal(res30.rows[2].clanCount, 15); // 15 个 TH16

  // 3. 仅有 15v30 中 15v15 的段位（冠军一），请求 warSize=30 自动安全回退 15v15 且 has30v30=false
  const champFallback = compareClanWithCwlBenchmark(th19Clan, cwlBenchmarks, {
    leagueId: 48000018,
    warSize: 30
  });
  assert.equal(champFallback.leagueId, 48000018);
  assert.equal(champFallback.warSize, 15);
  assert.equal(champFallback.has30v30, false);

  // 4. 人数不足判定（不足 15 或 30 人 -> muted，不下冲段结论）
  const smallClan = {
    warLeague: 'Master League I',
    members: Array.from({ length: 6 }, () => ({ townHallLevel: 18 }))
  };
  const underManned = compareClanWithCwlBenchmark(smallClan, cwlBenchmarks, { warSize: 15 });
  assert.equal(underManned.lineupCount, 6);
  assert.equal(underManned.missingMembers, 9);
  assert.equal(underManned.tone, 'muted');
  assert.match(underManned.verdict, /在部 6\/15 人（缺 9 人）/);

  // 10 名 TH19 选 30v30 也必须识别为缺员而非「具备冲段实力」
  const underManned30 = compareClanWithCwlBenchmark(
    { warLeague: 'Master League I', members: Array.from({ length: 10 }, () => ({ townHallLevel: 19 })) },
    cwlBenchmarks,
    { warSize: 30 }
  );
  assert.equal(underManned30.missingMembers, 20);
  assert.equal(underManned30.tone, 'muted');
  assert.match(underManned30.verdict, /缺 20 人/);

  // 30 名 TH9 必须算出真实均本 TH9（绝不能虚高成 TH15！）
  const allTh9 = compareClanWithCwlBenchmark(
    { warLeague: 'Master League I', members: Array.from({ length: 30 }, () => ({ townHallLevel: 9 })) },
    cwlBenchmarks,
    { warSize: 30 }
  );
  assert.equal(allTh9.clanAvgTh, 9);
  assert.equal(allTh9.tone, 'crimson');

  // 5. 明显低于均线 -> crimson
  const weakClan = {
    warLeague: 'Champion League I',
    members: Array.from({ length: 15 }, () => ({ townHallLevel: 15 }))
  };
  const weakRes = compareClanWithCwlBenchmark(weakClan, cwlBenchmarks, { warSize: 15 });
  assert.equal(weakRes.tone, 'crimson');
  assert.match(weakRes.verdict, /略低于同段位均线/);
});

test('filterLegendLeaderboard: searches by tag with/without #, player name, clan name, country name/code', () => {
  const items = [
    {
      rank: 1,
      tag: '#2PP9Q8U0',
      name: '小白龙',
      clanName: '梦回大唐',
      clanTag: '#2RUUUJ8JJ',
      countryName: '中国',
      countryCode: 'CN'
    },
    {
      rank: 2,
      tag: '#9Y8U7V6W',
      name: 'Klaus',
      clanName: 'Tribe Gaming',
      clanTag: '#TRIBE01',
      countryName: '德国',
      countryCode: 'DE'
    },
    null
  ];

  assert.equal(filterLegendLeaderboard(items, '').length, 3);
  assert.equal(filterLegendLeaderboard(items, '   ').length, 3);
  assert.deepEqual(filterLegendLeaderboard(null, 'abc'), []);

  // 带 # 和不带 # 的标签搜索（忽略大小写）
  assert.deepEqual(filterLegendLeaderboard(items, '#2pp9q8u0').map((x) => x.rank), [1]);
  assert.deepEqual(filterLegendLeaderboard(items, '2PP9Q8U0').map((x) => x.rank), [1]);
  assert.deepEqual(filterLegendLeaderboard(items, '#tribe01').map((x) => x.rank), [2]);
  assert.deepEqual(filterLegendLeaderboard(items, 'tribe01').map((x) => x.rank), [2]);

  // 昵称、部落名、中文国家名、国家代码搜索
  assert.deepEqual(filterLegendLeaderboard(items, '小白龙').map((x) => x.rank), [1]);
  assert.deepEqual(filterLegendLeaderboard(items, '梦回大唐').map((x) => x.rank), [1]);
  assert.deepEqual(filterLegendLeaderboard(items, '德国').map((x) => x.rank), [2]);
  assert.deepEqual(filterLegendLeaderboard(items, 'cn').map((x) => x.rank), [1]);
  assert.deepEqual(filterLegendLeaderboard(items, 'not-found-xyz'), []);
});

test('web/data/global-meta.json snapshot: passes normalizeGlobalMeta with real populated blocks', () => {
  const snapshotPath = path.resolve(__dirname, '../web/data/global-meta.json');
  if (!fs.existsSync(snapshotPath)) return;

  const raw = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
  const normalized = normalizeGlobalMeta(raw);
  assert.ok(normalized.updatedAt.length > 0);
  assert.ok(normalized.equipmentMeta && normalized.equipmentMeta.heroes.length >= 6);
  assert.ok(normalized.warBenchmarks && Object.keys(normalized.warBenchmarks.byTownHall).length > 0);
  assert.ok(normalized.cwlBenchmarks && normalized.cwlBenchmarks.leagues.length >= 22);
  assert.ok(
    normalized.legendLeaderboard &&
      normalized.legendLeaderboard.players.length > 0 &&
      normalized.legendLeaderboard.clans.length > 0
  );
});
