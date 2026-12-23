import test from 'node:test';
import assert from 'node:assert/strict';

import { SAMPLE_EXPORT_JSON, parseVillageExportJson } from '../web/js/core/village-parser.js';
import { calcEarthquakeDamage, calculatePlan } from '../web/js/core/zap-quake.js';
import { getUpgradeAdvice } from '../web/js/core/upgrade-advisor.js';
import { parseShareLink } from '../web/js/core/link-parser.js';
import { extractDetailPaths, parseDetailPage } from '../scripts/sync-live-layouts.mjs';
import { classifyNewsTag, polishCocChinese, extractArticlesFromNextHtml } from '../scripts/sync-official-news.mjs';
import { diffGameStats } from '../scripts/sync-game-stats.mjs';
import { decodeArmyParam } from '../scripts/sync-live-armies.mjs';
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

test('game-data: has >=18 curated armies spanning TH12-TH19 with valid official CopyArmy links', () => {
  assert.ok(GLOBAL_ARMIES.length >= 18, `Expected >=18 armies, got ${GLOBAL_ARMIES.length}`);
  for (const army of GLOBAL_ARMIES) {
    assert.match(army.copyUrl, /^https:\/\/link\.clashofclans\.com\/en\?action=CopyArmy&army=u\d+x\d+/);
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
