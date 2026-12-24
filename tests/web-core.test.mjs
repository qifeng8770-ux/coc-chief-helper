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
  transformRaidSeason
} from '../scripts/sync-alliance-live.mjs';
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
