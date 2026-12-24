import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SAMPLE_EXPORT_JSON, parseVillageExportJson } from '../web/js/core/village-parser.js';
import { calcEarthquakeDamage, calculatePlan } from '../web/js/core/zap-quake.js';
import { getUpgradeAdvice } from '../web/js/core/upgrade-advisor.js';
import { parseShareLink } from '../web/js/core/link-parser.js';
import { extractDetailPaths, parseDetailPage } from '../scripts/sync-live-layouts.mjs';
import { classifyNewsTag, polishCocChinese, extractArticlesFromNextHtml } from '../scripts/sync-official-news.mjs';
import { diffGameStats } from '../scripts/sync-game-stats.mjs';
import {
  decodeArmyParam,
  buildArmyCoreSignature,
  buildStableArmyId,
  fetchWarReportArmies
} from '../scripts/sync-live-armies.mjs';
import {
  transformClanProfileAndMembers,
  transformCurrentWar,
  transformRaidSeason,
  buildMemberDirectory,
  updateHistorySnapshots,
  computeInactiveRadar,
  summarizeWarSideStrength,
  buildWarStrengthCompare,
  sanitizeFetchError,
  mergeClanFetchResults
} from '../scripts/sync-alliance-live.mjs';
import {
  compactOfficialPlayer,
  mergePlayerSyncResults,
  isValidOfficialPlayerPayload
} from '../scripts/sync-alliance-players.mjs';
import { GLOBAL_ARMIES } from '../web/js/data/game-data.js';

test('village-parser: accurately parses real TH19 JSON structure (900000xx equipment, 6 heroes, timers, weak defense)', () => {
  const parsed = parseVillageExportJson(SAMPLE_EXPORT_JSON);
  assert.equal(parsed.townHall, 19);
  assert.equal(parsed.heroes.length, 6);
  assert.equal(parsed.upgradingHeroes.length, 1);
  assert.equal(parsed.upgradingHeroes[0].short, '蛮王');

  // 实时施工队列应按剩余时间升序排列，且含建筑与英雄
  assert.ok(parsed.activeUpgrades.length >= 5);
  assert.ok(parsed.activeUpgrades[0].timerSec <= parsed.activeUpgrades[1].timerSec);

  // 90000040 电靴 Lv.27 已成型，90000039 魔镜 Lv.1 与 90000022 火球 Lv.17 归入未成型排雷清单
  assert.ok(parsed.readyEpics.some((e) => e.key === 'electro_boots' && e.level === 27));
  assert.ok(parsed.missingEquipments.includes('magic_mirror'));
  assert.ok(parsed.missingEquipments.includes('fireball'));

  // 检测到未建 1000108 爆竹塔，以及 1 座 Lv.7 低级防空火箭短板
  assert.ok(parsed.missingDefenses.includes('firecracker_tower'));
  assert.ok(parsed.underleveledDefenses.some((d) => d.name === '防空火箭' && d.minLevel === 7 && d.maxLevel === 16));

  // 读取真实法术等级
  assert.equal(parsed.spellLevels.lightning, 9);
  assert.equal(parsed.spellLevels.earthquake, 8);
});

test('village-parser: parses pet/spell/siege/trap/guardian timers, decodes 4000109 Ruin Witch, and filters internal 90000062 placeholder', () => {
  const customJson = JSON.stringify({
    tag: '#GUCQCYLYV',
    buildings: [{ data: 1000001, lvl: 19 }],
    heroes: [{ data: 28000000, lvl: 47, timer: 69240 }],
    pets: [{ data: 73000016, lvl: 7, timer: 120000 }],
    units: [{ data: 4000109, lvl: 3, timer: 302400 }],
    spells: [{ data: 26000098, lvl: 4, timer: 180000 }],
    siege_machines: [{ data: 4000188, lvl: 2, timer: 240000 }],
    traps: [{ data: 12000006, lvl: 5, timer: 50000 }],
    guardians: [{ data: 107000008, lvl: 5, timer: 90000 }],
    equipment: [
      { data: 90000062, lvl: 1 },
      { data: 90000063, lvl: 2 }
    ]
  });
  const parsed = parseVillageExportJson(customJson);
  const names = parsed.activeUpgrades.map((u) => u.name);
  assert.ok(names.includes('战宠 · 喷嚏精'));
  assert.ok(names.includes('实验室 · 遗迹女巫'));
  assert.ok(names.includes('实验室 · 复活法术'));
  assert.ok(names.includes('实验室 · 天穹战车'));
  assert.ok(names.includes('陷阱 · 搜空地雷'));
  assert.ok(names.includes('守护者 · 伐木守卫'));
  assert.ok(parsed.activeUpgrades.some((u) => u.kind === 'pet' && u.fromLevel === 7 && u.toLevel === 8));
  assert.ok(!parsed.unknownNewEquipments.some((e) => e.id === 90000062));
  assert.ok(parsed.unknownNewEquipments.some((e) => e.id === 90000063 && e.level === 2));
});

test('village-parser: rejects malformed JSON cleanly', () => {
  assert.throws(() => parseVillageExportJson('{broken json'), /JSON 格式无效/);
});

test('zap-quake: TH19 Spiky Tower Lv.2 (6363 HP) with Lv.14 Lightning (760) + Lv.8 EQ (29%)', () => {
  // 6363 * 0.29 = 1845.27 -> 1845
  assert.equal(calcEarthquakeDamage(6363, 8, 1), 1845);
  const spikyPlan = calculatePlan({
    buildingId: 'spiky_tower',
    buildingLevel: 2,
    lightningLevel: 14,
    earthquakeLevel: 8
  });
  // Pure lightning: ceil(6363 / 760) = 9; 1 EQ + lightning: ceil((6363-1845)/760) = ceil(4518/760) = 6 -> 7 total (saves 2!)
  assert.equal(spikyPlan.best.eqCount, 1);
  assert.equal(spikyPlan.best.zapCount, 6);
  assert.equal(spikyPlan.best.totalSpace, 7);
  assert.equal(spikyPlan.savedSpace, 2);
});

test('upgrade-advisor: puts severely underleveled Air Defense in T0 and near-breakpoint epics in T1', () => {
  const parsed = parseVillageExportJson(SAMPLE_EXPORT_JSON);
  const advice = getUpgradeAdvice({
    townHall: parsed.townHall,
    stage: parsed.suggestedStage,
    playstyle: 'war',
    missingItems: parsed.missingEquipments,
    missingDefenses: parsed.missingDefenses,
    underleveledDefenses: parsed.underleveledDefenses,
    lowLevelEpics: parsed.lowLevelEpics
  });
  assert.equal(advice.tiers.length, 3);
  assert.match(advice.tiers[0].items[0].name, /Lv\.7 防空火箭/);
  const t1 = advice.tiers[1].items.map((x) => x.name).join(' ');
  assert.match(t1, /爆竹之塔/);
  assert.match(t1, /21\/24 级质变档/);
});

test('link-parser: extracts Global TH19 layout link from chat text', () => {
  const res = parseShareLink('群友分享TH19神阵 https://link.clashofclans.com/en?action=OpenLayout&id=TH19%3AWB%3AABC123 冲！');
  assert.equal(res.valid, true);
  assert.equal(res.kind, 'layout');
  assert.equal(res.townHall, 19);
});

test('sync-live-layouts: extracts TH19 detail paths and parses real OpenLayout link + image', () => {
  const listHtml = '<a href="/plans/th_19/war_43.html">x</a><a href="/plans/th_19/defence_22.html">y</a>';
  const paths = extractDetailPaths(listHtml, '/plans/th_19/', 5);
  assert.deepEqual(paths, ['/plans/th_19/war_43.html', '/plans/th_19/defence_22.html']);

  const detailHtml = `
    <img src="/pics/th19_plans/war/original/th19_war_43.jpg" />
    <a href="https://link.clashofclans.com/en?action=OpenLayout&amp;id=TH19%3AWB%3AAAAAVwTEST">Copy</a>
  `;
  const parsed = parseDetailPage(detailHtml, {
    village: 'home',
    townHall: 19,
    detailPath: '/plans/th_19/war_43.html'
  });
  assert.ok(parsed);
  assert.equal(parsed.townHall, 19);
  assert.equal(parsed.category, 'war');
  assert.equal(parsed.copyUrl, 'https://link.clashofclans.com/en?action=OpenLayout&id=TH19%3AWB%3AAAAAVwTEST');
  assert.equal(parsed.previewImage, 'https://clashofclans-layouts.com/pics/th19_plans/war/original/th19_war_43.jpg');
  assert.ok(parsed.requiredDefenses.includes('spiky_tower'));
});

test('sync-official-news: extracts Supercell blog articles from __NEXT_DATA__ and classifies tags', () => {
  const sampleHtml = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: {
      pageProps: {
        articles: [
          {
            id: 'n1',
            title: 'Town Hall 19 Update Release Notes!',
            linkUrl: '/en/games/clashofclans/blog/news/th19-release-notes',
            publishDate: '2026-11-20T12:00:00Z',
            thumbnail: { imgUrl: 'https://example.com/th19.png' }
          }
        ]
      }
    }
  })}</script>`;
  const arts = extractArticlesFromNextHtml(sampleHtml);
  assert.equal(arts.length, 1);
  assert.equal(arts[0].tag, '版本更新');
  assert.equal(arts[0].publishDate, '2026-11-20');
  assert.equal(classifyNewsTag('Balance Changes', '/balance').tag, '平衡调整');
  assert.equal(polishCocChinese('为什么 19 号市政厅的实验室如此繁忙？'), '为什么 19本大本营的实验室如此繁忙？');
  assert.equal(polishCocChinese('全新设备稀有度即将上线氏族战联赛'), '全新英雄装备稀有度即将上线部落对战联赛');
});

test('game-data: has >=18 curated armies spanning TH12-TH19 with valid official CopyArmy links and structured heroLoadout', () => {
  assert.ok(GLOBAL_ARMIES.length >= 18, `Expected >=18 armies, got ${GLOBAL_ARMIES.length}`);
  for (const army of GLOBAL_ARMIES) {
    assert.match(army.copyUrl, /^https:\/\/link\.clashofclans\.com\/en\?action=CopyArmy&army=u\d+x\d+/);
    assert.ok(Array.isArray(army.heroLoadout) && army.heroLoadout.length === 4, `${army.id} should have 4 heroes`);
    for (const h of army.heroLoadout) {
      assert.equal(typeof h.heroId, 'number');
      assert.ok(h.heroName && h.heroFullName);
      assert.match(h.heroIcon, /^\.\/assets\/heroes\/h_\d+\.png$/);
      assert.ok(['', '地面', '空中'].includes(h.mode));
      assert.ok(Array.isArray(h.equipments) && h.equipments.length === 2);
      for (const eq of h.equipments) {
        assert.equal(typeof eq.id, 'number');
        assert.ok(eq.name && !/[A-Za-z]/.test(eq.name));
        assert.match(eq.icon, /^\.\/assets\/equipment\/e_\d+\.png$/);
      }
    }
  }
});

test('sync-game-stats: detects defense HP changes and troop buff/nerf badges automatically', () => {
  const prev = {
    maxTownHall: 19,
    lightningDamage: { 14: 760 },
    defenseLevels: { air_defense: [{ level: 17, hp: 2150 }] },
    equipmentsById: { 90000040: { name: 'Electro Boots', hero: 'Royal Champion' } },
    troopStats: {
      飞龙: { maxLevel: 13, dps: 390, hp: 5700 },
      根蔓骑士: { maxLevel: 4, dps: 120, hp: 6200 }
    },
    troopBalanceMap: {}
  };
  const next = {
    maxTownHall: 19,
    lightningDamage: { 14: 760 },
    defenseLevels: { air_defense: [{ level: 17, hp: 2200 }] },
    equipmentsById: { 90000040: { name: 'Electro Boots', hero: 'Royal Champion' } },
    troopStats: {
      飞龙: { maxLevel: 13, dps: 415, hp: 5700 },
      根蔓骑士: { maxLevel: 4, dps: 120, hp: 5800 }
    }
  };
  const { changes, troopBalanceMap } = diffGameStats(prev, next, '2026-12-23');
  assert.ok(changes.some((c) => c.includes('防空火箭 Lv.17 血量: 2150 → 2200')));
  assert.equal(troopBalanceMap['飞龙'].status, 'buff');
  assert.equal(troopBalanceMap['根蔓骑士'].status, 'nerf');
});

test('sync-live-armies: decodes full 2026 CopyArmy string including hero equipments, troops & spells', () => {
  const decoded = decodeArmyParam(
    'h4p10e40_50-2p3e22_24u12x8-10x5-1x62s7x35-1x2',
    {
      troopByShortId: {
        8: { name: 'Dragon', housing_space: 20 },
        5: { name: 'Balloon', housing_space: 5 },
        62: { name: 'Battle Blimp', is_siege: true, housing_space: 1 }
      },
      spellByShortId: {
        35: { name: 'Invisibility Spell', housing_space: 1 },
        2: { name: 'Rage Spell', housing_space: 2 }
      }
    }
  );
  assert.equal(decoded.style, 'air');
  assert.equal(decoded.housingSpace, 290);
  assert.equal(decoded.siegeMachine, '攻城飞艇');
  assert.ok(decoded.requiredEquipments.includes('electro_boots'));
  assert.ok(decoded.requiredEquipments.includes('frost_flake'));
  assert.ok(decoded.requiredEquipments.includes('fireball'));
  assert.match(decoded.heroesHint, /闰土\(电靴\+冰霜薄片\)/);
});

test('sync-live-armies: keeps >7 troops and >5 spells without truncation and parses i/d CC reinforcements', () => {
  const staticLookup = {
    troopByShortId: {
      1: { name: 'Archer', housing_space: 1 },
      5: { name: 'Balloon', housing_space: 5 },
      6: { name: 'Wizard', housing_space: 4 },
      12: { name: 'Valkyrie', housing_space: 8 },
      23: { name: 'Baby Dragon', housing_space: 10 },
      28: { name: 'Super Wall Breaker', housing_space: 8, is_super: true },
      58: { name: 'Ice Golem', housing_space: 15 },
      82: { name: 'Headhunter', housing_space: 6 },
      195: { name: 'Barch Squad', housing_space: 15 },
      197: { name: 'Wall Breaker Squad', housing_space: 8 },
      203: { name: 'Healer Squad', housing_space: 70 },
      204: { name: 'P.E.K.K.A Titan Squad', housing_space: 44 },
      52: { name: 'Battle Blimp', is_siege: true, housing_space: 1 },
      53: { name: 'Yeti', housing_space: 18 }
    },
    spellByShortId: {
      2: { name: 'Rage Spell', housing_space: 2 },
      5: { name: 'Freeze Spell', housing_space: 1 },
      9: { name: 'Poison Spell', housing_space: 1 },
      17: { name: 'Skeleton Spell', housing_space: 1 },
      35: { name: 'Invisibility Spell', housing_space: 1 },
      53: { name: 'Recall Spell', housing_space: 2 },
      120: { name: 'Totem Spell', housing_space: 1 }
    }
  };

  // 12 种兵 + 7 种法术 + i 援军兵种(含飞艇) + d 援军法术
  const armyParam =
    'u3x1-1x5-1x6-1x12-1x23-2x28-2x58-1x82-4x195-1x197-1x203-3x204' +
    's1x2-1x5-1x9-1x17-3x35-1x53-1x120' +
    'i2x53-1x52' +
    'd1x2-1x5';
  const decoded = decodeArmyParam(armyParam, staticLookup);

  // I9: 完整保留全部 12 种兵与 7 种法术，绝不截断
  assert.equal(decoded.troops.length, 12);
  assert.equal(decoded.spells.length, 7);
  // 按人口占比降序：皮卡泰坦小队(132) > 天使小队(70) > 蛮弓小队(60) > ... > 弓箭手(3)
  assert.equal(decoded.troops[0].name, '皮卡泰坦小队');
  assert.equal(decoded.troops[1].name, '天使小队');
  assert.equal(decoded.troops[2].name, '蛮弓小队');
  assert.equal(decoded.troops[decoded.troops.length - 1].name, '弓箭手');
  // 法术按占用空间降序：隐身法术(3) 排第一，全部 7 种均保留
  assert.equal(decoded.spells[0].name, '隐身法术');
  assert.equal(decoded.housingSpace, 3 + 5 + 4 + 8 + 10 + 16 + 30 + 6 + 60 + 8 + 70 + 132);
  assert.equal(decoded.spellSpace, 2 + 1 + 1 + 1 + 3 + 2 + 1);
  assert.ok(decoded.requiredConditions.includes('super_troop'));

  // i/d 援军完整解析，且主配兵未带攻城机器时自动回退援军攻城机器
  assert.equal(decoded.ccTroops.length, 2);
  assert.deepEqual(
    decoded.ccTroops.map((t) => `${t.name}x${t.count}`),
    ['雪怪x2', '攻城飞艇x1']
  );
  assert.equal(decoded.ccSpells.length, 2);
  assert.deepEqual(
    decoded.ccSpells.map((s) => `${s.name}x${s.count}`),
    ['狂暴法术x1', '冰冻法术x1']
  );
  assert.equal(decoded.siegeMachine, '攻城飞艇');
  assert.equal(decoded.ccNote, '援军建议：雪怪×2、攻城飞艇×1 / 狂暴法术×1、冰冻法术×1');
});

test('sync-live-armies: decodes heroLoadout with mode (m0/m1), pet (p), and dual equipments (e)', () => {
  const staticLookup = {
    troopByShortId: {
      8: { name: 'Dragon', housing_space: 20 }
    },
    spellByShortId: {
      2: { name: 'Rage Spell', housing_space: 2 }
    }
  };

  // 咏王[空中]+喷嚏精+永恒书卷+生命宝石 / 蛮王+冰牙+蛇形手环+尖刺足球 / 龙爵+无战宠+火焰之心+复仇牌组 / 咏王[地面]+莱希+火球+狂暴宝石
  const armyParam = 'h2m1p16e4_5-0p9e32_14-7e52_60-2m0p0e22_24u10x8s2x2';
  const decoded = decodeArmyParam(armyParam, staticLookup);

  assert.equal(decoded.heroLoadout.length, 4);

  assert.deepEqual(decoded.heroLoadout[0], {
    heroId: 2,
    heroName: '咏王',
    heroFullName: '大守护者',
    heroIcon: './assets/heroes/h_2.png',
    mode: '空中',
    petId: 16,
    petName: '喷嚏精',
    petIcon: './assets/pets/p_16.png',
    equipments: [
      { id: 4, key: '', name: '永恒书卷', icon: './assets/equipment/e_4.png' },
      { id: 5, key: '', name: '生命宝石', icon: './assets/equipment/e_5.png' }
    ]
  });

  assert.deepEqual(decoded.heroLoadout[1], {
    heroId: 0,
    heroName: '蛮王',
    heroFullName: '野蛮人之王',
    heroIcon: './assets/heroes/h_0.png',
    mode: '',
    petId: 9,
    petName: '冰牙',
    petIcon: './assets/pets/p_9.png',
    equipments: [
      { id: 32, key: 'snake_bracelet', name: '蛇形手环', icon: './assets/equipment/e_32.png' },
      { id: 14, key: 'spiky_ball', name: '尖刺足球', icon: './assets/equipment/e_14.png' }
    ]
  });

  // 无战宠时 petId 必须为 null、petName/petIcon 为空串
  assert.deepEqual(decoded.heroLoadout[2], {
    heroId: 7,
    heroName: '龙爵',
    heroFullName: '飞龙公爵',
    heroIcon: './assets/heroes/h_7.png',
    mode: '',
    petId: null,
    petName: '',
    petIcon: '',
    equipments: [
      { id: 52, key: '', name: '火焰之心', icon: './assets/equipment/e_52.png' },
      { id: 60, key: 'revenge_deck', name: '复仇牌组', icon: './assets/equipment/e_60.png' }
    ]
  });

  // m0 -> '地面' 且 petId === 0 (莱希) 不可被 falsy 误判
  assert.equal(decoded.heroLoadout[3].mode, '地面');
  assert.equal(decoded.heroLoadout[3].petId, 0);
  assert.equal(decoded.heroLoadout[3].petName, '莱希');
  assert.equal(decoded.heroLoadout[3].petIcon, './assets/pets/p_0.png');
  assert.ok(decoded.requiredEquipments.includes('snake_bracelet'));
  assert.ok(decoded.requiredEquipments.includes('spiky_ball'));
  assert.ok(decoded.requiredEquipments.includes('revenge_deck'));
  assert.ok(decoded.requiredEquipments.includes('fireball'));
});

test('sync-live-armies: stable content-hash IDs stay invariant across order, rank, and date changes', async () => {
  const staticLookup = {
    troopByShortId: {
      8: { name: 'Dragon', housing_space: 20 },
      5: { name: 'Balloon', housing_space: 5 },
      52: { name: 'Battle Blimp', is_siege: true, housing_space: 1 },
      110: { name: 'Root Rider', housing_space: 20 }
    },
    spellByShortId: {
      2: { name: 'Rage Spell', housing_space: 2 },
      35: { name: 'Invisibility Spell', housing_space: 1 }
    }
  };

  const armyA1 = 'h4p10e40_50u12x8-10x5-1x52s7x35-1x2';
  // 同配兵但兵种/法术顺序调换、英雄配置微调
  const armyA2 = 'h1p9e39_48u10x5-12x8-1x52s1x2-7x35';
  const armyB = 'u8x110-10x5s2x2-5x35';

  assert.equal(buildArmyCoreSignature(armyA1, staticLookup), buildArmyCoreSignature(armyA2, staticLookup));
  const idWr1 = buildStableArmyId('wr', armyA1, staticLookup);
  const idWr2 = buildStableArmyId('wr', armyA2, staticLookup);
  const idWrB = buildStableArmyId('wr', armyB, staticLookup);
  const idYt1 = buildStableArmyId('yt', armyA1, staticLookup);

  assert.match(idWr1, /^live_army_wr_[0-9a-f]{10}$/);
  assert.match(idYt1, /^live_army_yt_[0-9a-f]{10}$/);
  assert.equal(idWr1, idWr2);
  assert.notEqual(idWr1, idWrB);
  assert.notEqual(idWr1, idYt1);

  // 模拟 War Report 次日排名互换（第 1 名 <-> 第 2 名）与日期变更，ID 必须 100% 保持不变
  const origFetch = globalThis.fetch;
  try {
    const day1Payload = [
      { name: 'Dragons', armyShareCode: armyA1, useCount: 1000, percentage: 30, averageStars: 2.7, averageDestruction: 94 },
      { name: 'Root Riders', armyShareCode: armyB, useCount: 800, percentage: 20, averageStars: 2.6, averageDestruction: 91 }
    ];
    const day2Payload = [
      { name: 'Root Riders', armyShareCode: armyB, useCount: 1200, percentage: 35, averageStars: 2.75, averageDestruction: 95 },
      { name: 'Dragons', armyShareCode: armyA2, useCount: 900, percentage: 25, averageStars: 2.68, averageDestruction: 93 }
    ];

    globalThis.fetch = async () => ({ ok: true, json: async () => day1Payload });
    const day1Items = await fetchWarReportArmies(staticLookup, { today: '2026-12-23' });

    globalThis.fetch = async () => ({ ok: true, json: async () => day2Payload });
    const day2Items = await fetchWarReportArmies(staticLookup, { today: '2026-12-24' });

    assert.equal(day1Items.length, 2);
    assert.equal(day2Items.length, 2);
    assert.equal(day1Items[0].id, idWr1);
    assert.equal(day1Items[1].id, idWrB);
    // 次日顺序颠倒后，同一套配兵 ID 完全一致
    assert.equal(day2Items[0].id, day1Items[1].id);
    assert.equal(day2Items[1].id, day1Items[0].id);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('alliance-clans: contains all 13 verified brother clans with unique #tags', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const clans = JSON.parse(fs.readFileSync(path.resolve(dir, '../web/data/alliance-clans.json'), 'utf8'));
  assert.equal(clans.length, 13);
  const tags = new Set();
  for (const c of clans) {
    assert.ok(c.name && c.name.trim().length > 0);
    assert.match(c.tag, /^#[0-9A-Z]+$/);
    assert.ok(!tags.has(c.tag), `Duplicate tag ${c.tag}`);
    tags.add(c.tag);
  }
  assert.ok(clans.some((c) => c.name === '梦回大唐' && c.tag === '#2RUUUJ8JJ'));
  assert.ok(clans.some((c) => c.name === 'AWPT WARRlOR' && c.tag === '#2VGYV22V'));
  assert.ok(clans.some((c) => c.name === '绵雨不落长安' && c.tag === '#2JYLU0Y2G'));

  const live = JSON.parse(fs.readFileSync(path.resolve(dir, '../web/data/alliance-live.json'), 'utf8'));
  assert.equal(live.clanCount, 13);
  assert.equal(Object.keys(live.clans || {}).length, 13);
  for (const c of clans) {
    assert.ok(live.clans[c.tag], `Missing ${c.tag} in alliance-live.json`);
  }
});

test('sync-alliance-live: transformClanProfileAndMembers computes sorted donations and zero-received safely', () => {
  const res = transformClanProfileAndMembers({
    tag: '2ruuuj8jj',
    name: '梦回大唐',
    clanLevel: 26,
    members: 3,
    clanPoints: 48200,
    warWins: 365,
    warWinStreak: 9,
    isWarLogPublic: true,
    warLeague: { name: 'Master League I' },
    badgeUrls: { small: 'https://example.com/badge.png' },
    memberList: [
      { tag: '#A1', name: '甲', role: 'member', townHallLevel: 18, trophies: 5100, clanRank: 2, donations: 0, donationsReceived: 0 },
      { tag: '#A2', name: '乙', role: 'coLeader', townHallLevel: 19, trophies: 5600, clanRank: 1, donations: 3500, donationsReceived: 0 },
      { tag: '#A3', name: '丙', role: 'leader', townHallLevel: 19, trophies: 5400, clanRank: 3, donations: 2400, donationsReceived: 1200 }
    ]
  });

  assert.equal(res.tag, '#2RUUUJ8JJ');
  assert.equal(res.clanLevel, 26);
  assert.equal(res.totalDonations, 5900);
  assert.equal(res.totalReceived, 1200);
  assert.equal(res.members.length, 3);
  assert.equal(res.members[0].name, '乙');
  assert.equal(res.members[0].roleLabel, '副首领');
  assert.equal(res.members[0].ratioLabel, '纯捐无收');
  assert.equal(res.members[1].name, '丙');
  assert.equal(res.members[1].ratio, 2);
  assert.equal(res.members[1].ratioLabel, '2.00');
  assert.equal(res.members[2].name, '甲');
  assert.equal(res.members[2].ratio, 0);
  assert.equal(res.members[2].ratioLabel, '0.00');
});

test('sync-alliance-live: transformCurrentWar extracts live score and sorted unattackedMembers', () => {
  const war = transformCurrentWar({
    state: 'inWar',
    teamSize: 15,
    attacksPerMember: 2,
    startTime: '20261224T010000.000Z',
    endTime: '20261225T010000.000Z',
    clan: {
      tag: '#2RUUUJ8JJ',
      name: '梦回大唐',
      stars: 39,
      destructionPercentage: 93.467,
      attacks: 25,
      members: [
        { tag: '#P2', name: '二号', townhallLevel: 19, mapPosition: 2, attacks: [{ stars: 3 }] },
        { tag: '#P1', name: '一号', townhallLevel: 19, mapPosition: 1, attacks: [{ stars: 3 }, { stars: 2 }] },
        { tag: '#P5', name: '五号', townhallLevel: 18, mapPosition: 5 }
      ]
    },
    opponent: {
      tag: '#OPP',
      name: '对手部落',
      stars: 36,
      destructionPercentage: 89.1,
      attacks: 27
    }
  });

  assert.equal(war.state, 'inWar');
  assert.equal(war.totalPossibleAttacks, 30);
  assert.equal(war.clan.stars, 39);
  assert.equal(war.clan.destructionPercentage, 93.47);
  assert.equal(war.clan.remainingAttacks, 5);
  assert.equal(war.opponent.remainingAttacks, 3);
  assert.equal(war.unattackedMembers.length, 2);
  assert.deepEqual(
    war.unattackedMembers.map((m) => `${m.mapPosition}:${m.name}:${m.attacksUsed}/${m.attacksRemaining}`),
    ['2:二号:1/1', '5:五号:0/2']
  );

  // notInWar 边界不返回残留成员
  const idle = transformCurrentWar({ state: 'notInWar' });
  assert.equal(idle.state, 'notInWar');
  assert.deepEqual(idle.unattackedMembers, []);
});

test('sync-alliance-live: transformRaidSeason calculates remainingAttacks and estimatedMedals', () => {
  const raid = transformRaidSeason({
    items: [
      {
        state: 'ongoing',
        startTime: '20261218T070000.000Z',
        endTime: '20261221T070000.000Z',
        capitalTotalLoot: 1420000,
        raidsCompleted: 16,
        totalAttacks: 240,
        enemyDistrictsDestroyed: 98,
        offensiveReward: 220,
        defensiveReward: 310,
        members: [
          { tag: '#M1', name: '大侠', attacks: 4, attackLimit: 5, bonusAttackLimit: 1, capitalResourcesLooted: 21500 },
          { tag: '#M2', name: '满刀王', attacks: 6, attackLimit: 5, bonusAttackLimit: 1, capitalResourcesLooted: 36800 }
        ]
      }
    ]
  });

  assert.ok(raid);
  assert.equal(raid.state, 'ongoing');
  assert.equal(raid.estimatedMedals, 220 * 6 + 310);
  assert.equal(raid.participantCount, 2);
  assert.equal(raid.unfinishedCount, 1);
  assert.equal(raid.members[0].name, '满刀王');
  assert.equal(raid.members[0].remainingAttacks, 0);
  assert.equal(raid.members[1].name, '大侠');
  assert.equal(raid.members[1].totalAttackLimit, 6);
  assert.equal(raid.members[1].remainingAttacks, 2);

  assert.equal(transformRaidSeason({ items: [] }), null);
});

test('sync-alliance-live: updateHistorySnapshots deduplicates same day and retains at most 10 UTC days', () => {
  let history = null;
  for (let day = 1; day <= 12; day += 1) {
    const date = `2026-12-${String(day).padStart(2, '0')}`;
    history = updateHistorySnapshots(
      history,
      {
        '#2RUUUJ8JJ': {
          tag: '#2RUUUJ8JJ',
          members: [
            { tag: '#P1', donations: day * 10, donationsReceived: day * 5, trophies: 5000 + day }
          ]
        }
      },
      date
    );
  }
  assert.equal(history.days.length, 10);
  assert.equal(history.days[0].date, '2026-12-03');
  assert.equal(history.days[9].date, '2026-12-12');
  assert.deepEqual(history.days[9].clans['#2RUUUJ8JJ']['#P1'], { d: 120, r: 60, t: 5012 });

  // 同一日期重复写入应原地覆盖而不重复追加
  const updatedSameDay = updateHistorySnapshots(
    history,
    {
      '#2RUUUJ8JJ': {
        tag: '#2RUUUJ8JJ',
        members: [{ tag: '#P1', donations: 999, donationsReceived: 88, trophies: 5200 }]
      }
    },
    '2026-12-12'
  );
  assert.equal(updatedSameDay.days.length, 10);
  assert.deepEqual(updatedSameDay.days[9].clans['#2RUUUJ8JJ']['#P1'], { d: 999, r: 88, t: 5200 });
});

test('sync-alliance-live: computeInactiveRadar handles season reset, missing raid, <3d downgrade and >=3d suspect accurately', () => {
  const historyDays = [
    {
      date: '2026-12-15',
      clans: { '#C1': { '#S1': { d: 100, r: 50, t: 5000 }, '#A1': { d: 100, r: 50, t: 5000 } } }
    },
    {
      date: '2026-12-17',
      clans: {
        '#C1': {
          '#S1': { d: 100, r: 50, t: 5000 }, // 7天零变化+有突袭数据零出刀 -> suspect
          '#R1': { d: 300, r: 200, t: 4800 }, // 换季负增量但新季已捐兵 -> active
          '#R2': { d: 300, r: 200, t: 4800 }, // 换季重置全0且杯数未动 -> watch（不进红牌）
          '#A1': { d: 100, r: 50, t: 5000 }, // 零捐零收但打了都城 -> active
          '#A2': { d: 100, r: 50, t: 5000 } // 零捐零收但杯数变动 -> active
        }
      }
    },
    {
      date: '2026-12-22',
      clans: { '#C1': { '#S1': { d: 100, r: 50, t: 5000 } } }
    },
    {
      date: '2026-12-24',
      clans: { '#C1': { '#S1': { d: 100, r: 50, t: 5000 } } }
    }
  ];

  const members = [
    { tag: '#A1', name: '都城劳模', roleLabel: '成员', townHallLevel: 19, donations: 100, donationsReceived: 50, trophies: 5000 },
    { tag: '#W1', name: '新来潜水', roleLabel: '成员', townHallLevel: 18, donations: 0, donationsReceived: 0, trophies: 4200 },
    { tag: '#S1', name: '疑似死鱼甲', roleLabel: '成员', townHallLevel: 19, donations: 100, donationsReceived: 50, trophies: 5000 },
    { tag: '#R1', name: '换季活跃王', roleLabel: '副首领', townHallLevel: 19, donations: 80, donationsReceived: 40, trophies: 4800 },
    { tag: '#R2', name: '换季静默乙', roleLabel: '长老', townHallLevel: 18, donations: 0, donationsReceived: 0, trophies: 4800 },
    { tag: '#A2', name: '打杯活跃', roleLabel: '成员', townHallLevel: 19, donations: 100, donationsReceived: 50, trophies: 5120 }
  ];
  const raidWeekend = {
    members: [{ tag: '#A1', attacks: 6 }]
  };

  const radar = computeInactiveRadar(members, raidWeekend, historyDays, '#C1');
  assert.equal(radar.compareDays, 7);
  assert.equal(radar.compareDate, '2026-12-17');
  assert.equal(radar.hasRaidData, true);
  assert.equal(radar.suspectCount, 1);
  assert.equal(radar.watchCount, 2);
  assert.equal(radar.rows.length, 6);
  // 排序严格：suspect -> watch -> active
  assert.deepEqual(
    radar.rows.map((r) => r.status),
    ['suspect', 'watch', 'watch', 'active', 'active', 'active']
  );

  // >=3天 + 有突袭记录 + 全零 -> suspect
  const s1 = radar.rows.find((r) => r.tag === '#S1');
  assert.equal(s1.status, 'suspect');
  assert.equal(s1.statusLabel, '疑似死鱼');
  assert.equal(s1.deltaDonations, 0);
  assert.equal(s1.deltaTrophies, 0);
  assert.match(s1.reason, /近7天零捐零收零突袭且杯数未动/);

  // 换季负增量但当期有捐兵 -> active（绝不当零活动）
  const r1 = radar.rows.find((r) => r.tag === '#R1');
  assert.equal(r1.status, 'active');
  assert.equal(r1.statusLabel, '活跃');
  assert.equal(r1.deltaDonations, -220);
  assert.equal(r1.reason, '新赛季活跃');

  // 换季全零且杯数未动 -> watch（不进红牌 suspect）
  const r2 = radar.rows.find((r) => r.tag === '#R2');
  assert.equal(r2.status, 'watch');
  assert.equal(r2.statusLabel, '待观察');
  assert.equal(r2.reason, '换季后暂无新动静');

  // 新来无基线且零动静 -> watch
  const w1 = radar.rows.find((r) => r.tag === '#W1');
  assert.equal(w1.status, 'watch');
  assert.equal(w1.compareDays, 0);
  assert.equal(w1.deltaDonations, null);

  // 基线不足 3 天（仅 2 天）-> 即使全零也降级为 watch，不得判 suspect
  const shortRadar = computeInactiveRadar(members, raidWeekend, historyDays.slice(2), '#C1');
  assert.equal(shortRadar.compareDays, 2);
  assert.equal(shortRadar.compareDate, '2026-12-22');
  assert.equal(shortRadar.hasRaidData, true);
  assert.equal(shortRadar.suspectCount, 0);
  const shortS1 = shortRadar.rows.find((r) => r.tag === '#S1');
  assert.equal(shortS1.status, 'watch');
  assert.match(shortS1.reason, /基线不足3天，暂观察/);

  // 缺少突袭数据（raidWeekend 为 null 或空 members）-> 即使 >=7 天也降级为 watch
  const noRaidRadar = computeInactiveRadar(members, null, historyDays, '#C1');
  assert.equal(noRaidRadar.compareDays, 7);
  assert.equal(noRaidRadar.hasRaidData, false);
  assert.equal(noRaidRadar.suspectCount, 0);
  const noRaidS1 = noRaidRadar.rows.find((r) => r.tag === '#S1');
  assert.equal(noRaidS1.status, 'watch');
  assert.match(noRaidS1.reason, /缺少突袭记录，暂观察/);
});

test('sync-alliance-live: summarizeWarSideStrength and buildWarStrengthCompare use full roster TH, pure epic count, coverage guard and 六王总级', () => {
  const makePlayer = (th, heroSumEach, maxedEpics, mythicCount = 0) => ({
    townHallLevel: th,
    heroes: [
      { name: 'Barbarian King', level: heroSumEach, maxLevel: 100, village: 'home' },
      { name: 'Archer Queen', level: heroSumEach, maxLevel: 100, village: 'home' },
      { name: 'Grand Warden', level: 75, maxLevel: 75, village: 'home' },
      { name: 'Royal Champion', level: 50, maxLevel: 50, village: 'home' },
      { name: 'Battle Machine', level: 35, maxLevel: 35, village: 'builderBase' },
      { name: 'Battle Copter', level: 35, maxLevel: 35, village: 'builderBase' }
    ],
    heroEquipment: [
      { name: 'Eternal Tome', level: 18, maxLevel: 18, village: 'home' }, // 普通满级不计入满级史诗
      { name: 'Fireball', level: 24, maxLevel: 27, village: 'home' }, // 未满级史诗不计入
      ...Array.from({ length: maxedEpics }, (_, i) => ({
        name: `Epic ${i}`,
        level: 27,
        maxLevel: 27,
        village: 'home'
      })),
      // 33 级神话装备不得混算为满级史诗
      ...Array.from({ length: mythicCount }, (_, i) => ({
        name: `Mythic ${i}`,
        level: 33,
        maxLevel: 33,
        village: 'home'
      }))
    ]
  });

  const ownDocs = [makePlayer(19, 100, 5, 2), makePlayer(19, 95, 4, 1), makePlayer(18, 90, 3, 1)];
  const oppDocs = [makePlayer(18, 85, 2, 1), makePlayer(18, 80, 1, 0), makePlayer(17, 75, 1, 0)];

  const ownSummary = summarizeWarSideStrength(ownDocs);
  assert.equal(ownSummary.count, 3);
  assert.equal(ownSummary.sampleSize, 3);
  assert.equal(ownSummary.sampleTarget, 3);
  assert.equal(ownSummary.sampleCoverage, 1);
  assert.equal(ownSummary.th19Count, 2);
  assert.equal(ownSummary.th18Count, 1);
  assert.equal(ownSummary.avgTh, 18.7);
  // (325 + 315 + 305) / 3 = 315（已排除夜世界战机/直升机）
  assert.equal(ownSummary.avgHeroSum, 315);
  // 仅统计纯史诗满级（5+4+3)/3 = 4，不含 33 级神话
  assert.equal(ownSummary.avgMaxedEpics, 4);

  const cmpWin = buildWarStrengthCompare(ownDocs, oppDocs);
  assert.equal(cmpWin.sampleIncomplete, false);
  assert.equal(cmpWin.advantage, 'own');
  assert.equal(cmpWin.diff.th19, 2);
  assert.match(cmpWin.verdict, /我方 19 本多 2 座/);
  assert.match(cmpWin.verdict, /六王总级 \+30/);
  assert.doesNotMatch(cmpWin.verdict, /六王均级/);
  assert.match(cmpWin.verdict, /优势局/);

  const cmpLose = buildWarStrengthCompare(oppDocs, ownDocs);
  assert.equal(cmpLose.sampleIncomplete, false);
  assert.equal(cmpLose.advantage, 'opp');
  assert.match(cmpLose.verdict, /对手 19 本多 2 座/);
  assert.match(cmpLose.verdict, /六王总级 -30/);
  assert.match(cmpLose.verdict, /硬仗/);

  const cmpEven = buildWarStrengthCompare(ownDocs, ownDocs);
  assert.equal(cmpEven.sampleIncomplete, false);
  assert.equal(cmpEven.advantage, 'even');
  assert.match(cmpEven.verdict, /势均力敌/);

  // 敌方玩家详情仅成功拉取 1/5（覆盖率 20% < 60%），但战争名单 5 人全员有 townhallLevel：
  // TH19/TH18/均本 必须按全员战争名单精准统计，且因样本覆盖不足抑制胜负结论
  const ownRoster = [
    { tag: '#O1', townhallLevel: 19 },
    { tag: '#O2', townhallLevel: 19 },
    { tag: '#O3', townhallLevel: 18 },
    { tag: '#O4', townhallLevel: 18 },
    { tag: '#O5', townhallLevel: 18 }
  ];
  const oppRoster = [
    { tag: '#E1', townhallLevel: 19 },
    { tag: '#E2', townhallLevel: 19 },
    { tag: '#E3', townhallLevel: 19 },
    { tag: '#E4', townhallLevel: 19 },
    { tag: '#E5', townhallLevel: 18 }
  ];
  const ownFullDocs = [
    makePlayer(19, 100, 4),
    makePlayer(19, 98, 4),
    makePlayer(18, 92, 3),
    makePlayer(18, 90, 3),
    makePlayer(18, 88, 2)
  ];
  const oppPartialDocs = [makePlayer(18, 70, 0)]; // 仅拉到 1 个 18 本，但对手名单实有 4 座 19 本

  const cmpIncomplete = buildWarStrengthCompare(ownFullDocs, oppPartialDocs, {
    ownCount: 5,
    oppCount: 5,
    ownRoster,
    oppRoster
  });
  assert.equal(cmpIncomplete.own.th19Count, 2);
  assert.equal(cmpIncomplete.opponent.th19Count, 4);
  assert.equal(cmpIncomplete.opponent.th18Count, 1);
  assert.equal(cmpIncomplete.opponent.avgTh, 18.8);
  assert.equal(cmpIncomplete.opponent.sampleSize, 1);
  assert.equal(cmpIncomplete.opponent.sampleTarget, 5);
  assert.equal(cmpIncomplete.opponent.sampleCoverage, 0.2);
  assert.equal(cmpIncomplete.diff.th19, -2);
  assert.equal(cmpIncomplete.sampleIncomplete, true);
  assert.equal(cmpIncomplete.advantage, 'even');
  assert.equal(cmpIncomplete.verdict, '双方样本覆盖不足 · 仅供参考');

  // 缺失 maxLevel 的 33 级暴雪战斧（神话）不得混入纯史诗计数
  const mythicNoMax = summarizeWarSideStrength([
    {
      townHallLevel: 19,
      heroes: [{ name: 'Barbarian King', level: 100 }],
      heroEquipment: [
        { name: 'Electro Boots', level: 27 },
        { name: 'Blizzard Axe', level: 33 }
      ]
    }
  ]);
  assert.equal(mythicNoMax.avgMaxedEpics, 1);

  const emptySummary = summarizeWarSideStrength([]);
  assert.equal(emptySummary.sampleSize, 0);
  assert.equal(emptySummary.sampleCoverage, 0);
  assert.equal(emptySummary.avgHeroSum, 0);
});

test('sync-alliance-live: mergeClanFetchResults preserves previous snapshots on failure and sanitizes error messages', () => {
  const prevClan = {
    tag: '#2RUUUJ8JJ',
    name: '梦回大唐',
    alias: '梦回大唐',
    memberCount: 1,
    members: [{ tag: '#P1', name: '甲', donations: 500, donationsReceived: 100, trophies: 5400 }],
    currentWar: { state: 'inWar', teamSize: 15 },
    raidWeekend: { state: 'ongoing', estimatedMedals: 1500 },
    inactiveRadar: { compareDays: 5, compareDate: '2026-12-19', hasRaidData: true, suspectCount: 0, watchCount: 0, rows: [] },
    error: ''
  };
  const entry = { tag: '#2RUUUJ8JJ', name: '梦回大唐' };

  // 1) profile HTTP 503 且含上游敏感 message -> 保留旧快照、stale: true、error 严格脱敏仅 HTTP 503
  const profileFail = mergeClanFetchResults({
    entry,
    prevClan,
    profileSettled: {
      status: 'fulfilled',
      value: { ok: false, status: 503, data: { reason: 'inMaintenance', message: 'secret proxy internal detail' } }
    },
    warSettled: { status: 'rejected', reason: Object.assign(new Error('aborted'), { name: 'AbortError' }) },
    raidSettled: { status: 'rejected', reason: new Error('network down') }
  });
  assert.equal(profileFail.fresh, false);
  assert.equal(profileFail.clan.stale, true);
  assert.equal(profileFail.clan.error, 'HTTP 503');
  assert.doesNotMatch(profileFail.clan.error, /secret|proxy|inMaintenance/i);
  assert.equal(profileFail.clan.members.length, 1);

  // 2) timeout 与网络错误脱敏
  assert.equal(
    sanitizeFetchError({ status: 'rejected', reason: Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }) }),
    'timeout'
  );
  assert.equal(
    sanitizeFetchError({ status: 'rejected', reason: new Error('getaddrinfo ENOTFOUND internal.proxy') }),
    'fetch_error'
  );

  // 3) profile 成功，war 超时 + raid 500 -> 保留上次有效 currentWar 与 raidWeekend
  const partialOk = mergeClanFetchResults({
    entry,
    prevClan,
    profileSettled: {
      status: 'fulfilled',
      value: {
        ok: true,
        status: 200,
        data: {
          tag: '#2RUUUJ8JJ',
          name: '梦回大唐',
          clanLevel: 26,
          memberList: [{ tag: '#P1', name: '甲', donations: 600, donationsReceived: 120, trophies: 5450 }]
        }
      }
    },
    warSettled: { status: 'rejected', reason: Object.assign(new Error('aborted'), { name: 'AbortError' }) },
    raidSettled: { status: 'fulfilled', value: { ok: false, status: 500, data: null } }
  });
  assert.equal(partialOk.fresh, true);
  assert.equal(partialOk.clan.stale, false);
  assert.equal(partialOk.clan.error, '');
  assert.deepEqual(partialOk.clan.currentWar, prevClan.currentWar);
  assert.deepEqual(partialOk.clan.raidWeekend, { ...prevClan.raidWeekend, stale: true });

  // 3b) 过期 raidWeekend 回退不得绕过死鱼雷达保护（hasRaidData 必须为 false，降级为 watch 而非 suspect）
  const staleRaidRadar = computeInactiveRadar(
    [{ tag: '#P1', name: '甲', donations: 500, donationsReceived: 100, trophies: 5400 }],
    { state: 'ended', members: [{ tag: '#P2', attacks: 6 }], stale: true },
    [
      { date: '2026-12-18', clans: { '#2RUUUJ8JJ': { '#P1': { d: 500, r: 100, t: 5400 } } } },
      { date: '2026-12-24', clans: { '#2RUUUJ8JJ': { '#P1': { d: 500, r: 100, t: 5400 } } } }
    ],
    '#2RUUUJ8JJ',
    '2026-12-24'
  );
  assert.equal(staleRaidRadar.hasRaidData, false);
  assert.equal(staleRaidRadar.suspectCount, 0);
  assert.equal(staleRaidRadar.watchCount, 1);

  // 3c) HTTP 200 但响应为空对象 {} 时必须触发保底不覆写为 0 成员
  const empty200 = mergeClanFetchResults({
    entry,
    prevClan,
    profileSettled: { status: 'fulfilled', value: { ok: true, status: 200, data: {} } },
    warSettled: { status: 'fulfilled', value: { ok: false, status: 500, data: null } },
    raidSettled: { status: 'fulfilled', value: { ok: false, status: 500, data: null } }
  });
  assert.equal(empty200.fresh, false);
  assert.equal(empty200.clan.stale, true);
  assert.equal(empty200.clan.members.length, 1);

  // 4) war 明确返回 403 私密 -> 切为 private，不沿用旧战况
  const privateWar = mergeClanFetchResults({
    entry,
    prevClan,
    profileSettled: {
      status: 'fulfilled',
      value: {
        ok: true,
        status: 200,
        data: { tag: '#2RUUUJ8JJ', name: '梦回大唐', clanLevel: 26, memberList: [] }
      }
    },
    warSettled: { status: 'fulfilled', value: { ok: false, status: 403, data: { reason: 'accessDenied' } } },
    raidSettled: { status: 'fulfilled', value: { ok: true, status: 200, data: { items: [] } } }
  });
  assert.equal(privateWar.clan.currentWar.state, 'private');
  assert.equal(privateWar.clan.raidWeekend, null);
});

test('sync-alliance-players: mergePlayerSyncResults retains failed active members, drops departed members and aborts on empty/zero fresh sync', () => {
  const prevPlayers = {
    '#P1': { tag: '#P1', name: '旧甲', clanTag: '#C1', clanName: '梦回大唐', th: 19 },
    '#P2': { tag: '#P2', name: '旧乙', clanTag: '#C1', clanName: '梦回大唐', th: 18 },
    '#LEFT': { tag: '#LEFT', name: '已退盟', clanTag: '#C1', clanName: '梦回大唐', th: 17 }
  };
  const targets = [
    { tag: '#P1', clanTag: '#C1', clanName: '梦回大唐' },
    { tag: '#P2', clanTag: '#C2', clanName: '云之巅' }
  ];

  // #P1 拉取成功，#P2 429/超时失败保留旧档案（并更新兄弟部落归属），#LEFT 已退盟不在 targets 中被自然剔除
  const partial = mergePlayerSyncResults(
    targets,
    { '#P1': { tag: '#P1', name: '新甲', clanTag: '#C1', clanName: '梦回大唐', th: 19 } },
    prevPlayers
  );
  assert.equal(partial.shouldAbort, false);
  assert.equal(partial.freshCount, 1);
  assert.equal(partial.retainedCount, 1);
  assert.equal(partial.failedCount, 1);
  assert.equal(partial.players['#P1'].name, '新甲');
  assert.equal(partial.players['#P2'].name, '旧乙');
  assert.equal(partial.players['#P2'].clanTag, '#C2');
  assert.equal(partial.players['#P2'].clanName, '云之巅');
  assert.equal(partial.players['#LEFT'], undefined);

  // targets 为空且 prevPlayers 非空 -> 拒绝覆写
  const emptyTargets = mergePlayerSyncResults([], {}, prevPlayers);
  assert.equal(emptyTargets.shouldAbort, true);
  assert.equal(emptyTargets.abortReason, 'empty_targets');

  // 整轮 0 条新成功且 prevPlayers 非空 -> 拒绝覆写
  const zeroFresh = mergePlayerSyncResults(targets, {}, prevPlayers);
  assert.equal(zeroFresh.shouldAbort, true);
  assert.equal(zeroFresh.abortReason, 'zero_fresh_sync');
  assert.equal(zeroFresh.freshCount, 0);

  // 官方玩家响应体校验（拒绝 {} 空对象、标签不匹配、缺 townHallLevel/heroes）
  assert.equal(
    isValidOfficialPlayerPayload({ tag: '#QCLJJRU08', townHallLevel: 19, heroes: [] }, '#QCLJJRU08'),
    true
  );
  assert.equal(isValidOfficialPlayerPayload({}, '#QCLJJRU08'), false);
  assert.equal(isValidOfficialPlayerPayload({ tag: '#OTHER', townHallLevel: 19, heroes: [] }, '#QCLJJRU08'), false);
  assert.equal(isValidOfficialPlayerPayload({ tag: '#QCLJJRU08', townHallLevel: 0, heroes: [] }, '#QCLJJRU08'), false);
  assert.equal(isValidOfficialPlayerPayload({ tag: '#QCLJJRU08', townHallLevel: 19 }, '#QCLJJRU08'), false);
});

test('sync-alliance-players: compactOfficialPlayer extracts home heroes, equipment, and zap/quake spell levels', () => {
  const compact = compactOfficialPlayer(
    {
      tag: 'qcljjru08',
      name: '小白龙只会守雪山门',
      townHallLevel: 19,
      expLevel: 268,
      trophies: 5480,
      bestTrophies: 6120,
      warStars: 2350,
      donations: 521,
      donationsReceived: 400,
      heroes: [
        { name: 'Barbarian King', level: 100, maxLevel: 100, village: 'home' },
        { name: 'Archer Queen', level: 100, maxLevel: 100, village: 'home' },
        { name: 'Battle Machine', level: 35, maxLevel: 35, village: 'builderBase' }
      ],
      heroEquipment: [
        { name: 'Electro Boots', level: 27, maxLevel: 27, village: 'home' },
        { name: 'Fireball', level: 21, maxLevel: 27, village: 'home' }
      ],
      spells: [
        { name: 'Lightning Spell', level: 14, maxLevel: 14, village: 'home' },
        { name: 'Earthquake Spell', level: 8, maxLevel: 8, village: 'home' },
        { name: 'Rage Spell', level: 6, maxLevel: 6, village: 'home' }
      ]
    },
    { clanTag: '#2RUUUJ8JJ', clanName: '梦回大唐' }
  );

  assert.equal(compact.tag, '#QCLJJRU08');
  assert.equal(compact.clanTag, '#2RUUUJ8JJ');
  assert.equal(compact.clanName, '梦回大唐');
  assert.equal(compact.th, 19);
  assert.equal(compact.expLevel, 268);
  assert.equal(compact.bestTrophies, 6120);
  assert.equal(compact.warStars, 2350);
  assert.equal(compact.heroes.length, 2);
  assert.deepEqual(compact.heroes[0], { name: 'Barbarian King', level: 100, maxLevel: 100 });
  assert.equal(compact.equipment.length, 2);
  assert.deepEqual(compact.equipment[0], { name: 'Electro Boots', level: 27, maxLevel: 27 });
  assert.deepEqual(compact.spells, { lightning: 14, earthquake: 8 });
});

test('alliance synced data: preserves 13/13 real clans with memberDirectory, inactiveRadar, history & players skeleton', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const live = JSON.parse(fs.readFileSync(path.resolve(dir, '../web/data/alliance-live.json'), 'utf8'));
  const history = JSON.parse(fs.readFileSync(path.resolve(dir, '../web/data/alliance-history.json'), 'utf8'));
  const players = JSON.parse(fs.readFileSync(path.resolve(dir, '../web/data/alliance-players.json'), 'utf8'));

  assert.equal(live.configured, true);
  assert.equal(live.syncedCount, 13);
  assert.equal(live.clanCount, 13);

  const dirEntries = Object.keys(live.memberDirectory || {});
  assert.ok(dirEntries.length >= 550, `Expected >=550 alliance members in memberDirectory, got ${dirEntries.length}`);
  assert.equal(live.memberDirectory['#QCLJJRU08']?.clanTag, '#2RUUUJ8JJ');
  assert.equal(live.memberDirectory['#QCLJJRU08']?.clanName, '梦回大唐');

  // 与 buildMemberDirectory 纯函数结果保持一致
  const rebuilt = buildMemberDirectory(live.clans);
  assert.equal(Object.keys(rebuilt).length, dirEntries.length);

  for (const [clanTag, clan] of Object.entries(live.clans)) {
    assert.ok(clan.inactiveRadar, `Missing inactiveRadar on ${clanTag}`);
    assert.equal(clan.inactiveRadar.rows.length, clan.members.length);
  }

  assert.ok(Array.isArray(history.days) && history.days.length >= 1 && history.days.length <= 10);
  assert.equal(Object.keys(history.days[0].clans || {}).length, 13);

  assert.equal(typeof players.configured, 'boolean');
  assert.equal(typeof players.count, 'number');
  assert.equal(typeof players.players, 'object');
});
