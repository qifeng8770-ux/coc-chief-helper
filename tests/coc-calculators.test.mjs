import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BUILDINGS as CALC_BUILDINGS,
  FIREBALL_DAMAGE,
  GIANT_ARROW_DAMAGE,
  ROCKET_SPEAR_DATA,
  COMMON_ORE_TABLE,
  EPIC_ORE_TABLE,
  LEAGUE_DAILY_ORE,
  calcFireballPlan,
  calcGiantArrowTargets,
  calcRocketSpearShots,
  calcOreUpgradeCost,
  calcHammerVsPotion,
  summarizeVillageTimers
} from '../web/js/core/coc-calculators.js';
import { BUILDINGS as ZQ_VERSIONED_BUILDINGS } from '../web/js/core/zap-quake.js?v=20261224-12';
import { SAMPLE_EXPORT_JSON, parseVillageExportJson } from '../web/js/core/village-parser.js?v=20261224-12';

test('data tables: Fireball 1..27, Giant Arrow 1..18, Rocket Spear 1..27, and Ore totals match official values', () => {
  // Fireball 1..27 strictly monotonic & key anchors
  assert.equal(Object.keys(FIREBALL_DAMAGE).length, 27);
  assert.equal(FIREBALL_DAMAGE[1], 1500);
  assert.equal(FIREBALL_DAMAGE[18], 3100);
  assert.equal(FIREBALL_DAMAGE[21], 3400);
  assert.equal(FIREBALL_DAMAGE[24], 3700);
  assert.equal(FIREBALL_DAMAGE[27], 4100);
  for (let lv = 2; lv <= 27; lv += 1) {
    assert.ok(FIREBALL_DAMAGE[lv] > FIREBALL_DAMAGE[lv - 1], `Fireball Lv.${lv} should exceed Lv.${lv - 1}`);
  }

  // Giant Arrow 1..18 anchors
  assert.equal(Object.keys(GIANT_ARROW_DAMAGE).length, 18);
  assert.equal(GIANT_ARROW_DAMAGE[1], 500);
  assert.equal(GIANT_ARROW_DAMAGE[9], 1050);
  assert.equal(GIANT_ARROW_DAMAGE[12], 1500);
  assert.equal(GIANT_ARROW_DAMAGE[15], 1750);
  assert.equal(GIANT_ARROW_DAMAGE[18], 1950);

  // Rocket Spear 1..27 shots & totalBonusDamage consistency
  assert.equal(Object.keys(ROCKET_SPEAR_DATA).length, 27);
  assert.equal(ROCKET_SPEAR_DATA[18].shots, 8);
  assert.equal(ROCKET_SPEAR_DATA[27].shots, 10);
  for (let lv = 1; lv <= 27; lv += 1) {
    const row = ROCKET_SPEAR_DATA[lv];
    assert.equal(row.totalBonusDamage, row.bonusDamage * row.shots);
  }

  // Common Ore table 1..18 exact official cumulative total
  assert.equal(COMMON_ORE_TABLE.length, 18);
  const commonSum = COMMON_ORE_TABLE.reduce(
    (acc, r) => ({ shiny: acc.shiny + r.shiny, glowy: acc.glowy + r.glowy, starry: acc.starry + r.starry }),
    { shiny: 0, glowy: 0, starry: 0 }
  );
  assert.deepEqual(commonSum, { shiny: 27260, glowy: 1920, starry: 0 });

  // Epic Ore table 1..27 exact official cumulative total
  assert.equal(EPIC_ORE_TABLE.length, 27);
  const epicSum = EPIC_ORE_TABLE.reduce(
    (acc, r) => ({ shiny: acc.shiny + r.shiny, glowy: acc.glowy + r.glowy, starry: acc.starry + r.starry }),
    { shiny: 0, glowy: 0, starry: 0 }
  );
  assert.deepEqual(epicSum, { shiny: 56060, glowy: 3720, starry: 480 });

  // League daily ore includes legend/titan/champion/master/crystal
  const leagueLabels = LEAGUE_DAILY_ORE.map((l) => l.label).join(',');
  for (const kw of ['传奇', '泰坦', '冠军', '大师', '水晶']) {
    assert.ok(leagueLabels.includes(kw), `LEAGUE_DAILY_ORE should include ${kw}`);
  }
});

test('calcFireballPlan: handles instant kill, EQ diminishing returns (1, 1/3, 1/5, 1/7), IEEE-754 safety, and out-of-range clamping', () => {
  // 1. Instant kill: Lv.27 Fireball (4100) vs 4000 HP X-Bow
  const instant = calcFireballPlan({ targetHp: 4000, fireballLevel: 27, eqLevel: 8, lightningLevel: 14 });
  assert.equal(instant.instantKill, true);
  assert.equal(instant.plans.length, 5);
  assert.equal(instant.bestPlan.eqCount, 0);
  assert.equal(instant.bestPlan.lightningCount, 0);
  assert.equal(instant.bestPlan.spellSpace, 0);
  assert.equal(instant.bestPlan.recommended, true);
  assert.equal(instant.plans.filter((p) => p.recommended).length, 1);

  // 2. High HP target: Lv.27 Fireball (4100) vs TH19 Firecracker Tower (6700 HP)
  // 0 EQ -> need 2600 -> 4 zap (4 space)
  // 1 EQ -> 6700 * 0.29 = 1943 -> rem 657 -> 1 zap (2 space!)
  // 2 EQ -> 6700 * 0.29 * (4/3) = 2590.66 -> 2590 -> rem 10 -> 1 zap (3 space)
  // 3 EQ -> 6700 * 0.29 * (1 + 1/3 + 1/5) = 2979.26 -> 2979 -> 0 zap (3 space)
  const highHp = calcFireballPlan({ targetHp: 6700, fireballLevel: 27, eqLevel: 8, lightningLevel: 14 });
  assert.equal(highHp.instantKill, false);
  assert.equal(highHp.plans[1].eqDamage, 1943);
  assert.equal(highHp.plans[1].lightningCount, 1);
  assert.equal(highHp.plans[2].eqDamage, 2590);
  assert.equal(highHp.plans[3].eqDamage, 2979);
  assert.equal(highHp.bestPlan.eqCount, 1);
  assert.equal(highHp.bestPlan.lightningCount, 1);
  assert.equal(highHp.bestPlan.spellSpace, 2);

  // 3. IEEE-754 precision trap: 1000 * 0.29 = 289.99999999999994 -> must floor to 290 with +1e-9
  const ieee = calcFireballPlan({ targetHp: 1000, fireballLevel: 1, eqLevel: 8, lightningLevel: 14 });
  assert.equal(ieee.plans[1].eqDamage, 290);

  // 4. Out-of-range levels and zero HP boundary
  const clamped = calcFireballPlan({ targetHp: 0, fireballLevel: 99, eqLevel: -2, lightningLevel: 100 });
  assert.equal(clamped.fireballDamage, 4100);
  assert.equal(clamped.eqPercent, 0.145);
  assert.equal(clamped.lightningDamage, 760);
  assert.equal(clamped.instantKill, false);
  assert.equal(clamped.bestPlan.spellSpace, 0);
});

test('calcGiantArrowTargets: covers Air Defense, Air Sweeper, Spell Tower, Builder Hut and key breakpoints', () => {
  // Lv.18 Giant Arrow (1950): kills Lv.15 Air Defense (1950), Lv.7 Air Sweeper (1050), Lv.7 Builder Hut (1950), cannot kill Lv.1 Spell Tower (2500)
  const lv18 = calcGiantArrowTargets({ arrowLevel: 18 });
  assert.equal(lv18.arrowDamage, 1950);

  const ad = lv18.results.find((r) => r.id === 'air_defense');
  assert.ok(ad);
  assert.equal(ad.maxKilledLevel, 15);
  assert.equal(ad.maxKilledHp, 1950);
  assert.equal(ad.canKillMax, false);
  assert.equal(ad.gapToMax, 200); // max Lv.17 is 2150

  const sweeper = lv18.results.find((r) => r.id === 'air_sweeper');
  assert.ok(sweeper);
  assert.equal(sweeper.canKillMax, true);
  assert.equal(sweeper.gapToMax, 0);

  const spellTower = lv18.results.find((r) => r.id === 'spell_tower');
  assert.ok(spellTower);
  assert.equal(spellTower.maxKilledLevel, 0);
  assert.equal(spellTower.maxHp, 3100);
  assert.equal(spellTower.gapToMax, 1150);

  const builderHut = lv18.results.find((r) => r.id === 'builder_hut');
  assert.ok(builderHut);
  assert.equal(builderHut.maxKilledLevel, 7);

  // Lv.9 Giant Arrow (1050) exactly one-shots max Air Sweeper Lv.7 (1050)
  const lv9 = calcGiantArrowTargets({ arrowLevel: 9 });
  const sweeperLv9 = lv9.results.find((r) => r.id === 'air_sweeper');
  assert.equal(sweeperLv9.canKillMax, true);
  assert.equal(sweeperLv9.maxKilledLevel, 7);

  // Out-of-range arrow level clamps safely
  const clamped = calcGiantArrowTargets({ arrowLevel: 999 });
  assert.equal(clamped.arrowLevel, 18);
  assert.equal(clamped.arrowDamage, 1950);

  // I1 regression: shared versioned zap-quake module instance + cloned buildings array still yields all 13 buildings
  assert.equal(CALC_BUILDINGS, ZQ_VERSIONED_BUILDINGS);
  assert.equal(lv18.results.length, 13);

  const clonedBuildings = CALC_BUILDINGS.map((b) => ({ ...b, levels: [...b.levels] }));
  const fromClone = calcGiantArrowTargets({ arrowLevel: 18, buildings: clonedBuildings });
  assert.equal(fromClone.results.length, 13);
  assert.ok(fromClone.results.some((r) => r.id === 'spell_tower'));
  assert.ok(fromClone.results.some((r) => r.id === 'builder_hut'));

  // Explicit includeExtraTargets: false excludes extra targets (11 buildings only)
  const withoutExtra = calcGiantArrowTargets({
    arrowLevel: 18,
    buildings: clonedBuildings,
    includeExtraTargets: false
  });
  assert.equal(withoutExtra.results.length, 11);
  assert.equal(withoutExtra.results.some((r) => r.id === 'spell_tower'), false);
  assert.equal(withoutExtra.results.some((r) => r.id === 'builder_hut'), false);
});

test('calcRocketSpearShots: calculates shots needed, leftover shots, failure remaining HP, and zero-DPS non-fallback', () => {
  // Default Lv.27 (bonus 460, 10 shots) + 620 DPS (base 744) => 1204 per shot
  const res = calcRocketSpearShots({ targetHp: 6000, spearLevel: 27, championDps: 620 });
  assert.equal(res.perShotDamage, 1204);
  assert.equal(res.shotsAvailable, 10);
  assert.equal(res.shotsNeeded, 5);
  assert.equal(res.canKill, true);
  assert.equal(res.remainingHp, 0);
  assert.equal(res.leftoverShots, 5);

  // Unkillable ultra-high HP target
  const unkillable = calcRocketSpearShots({ targetHp: 15000, spearLevel: 27, championDps: 620 });
  assert.equal(unkillable.canKill, false);
  assert.equal(unkillable.shotsNeeded, 13);
  assert.equal(unkillable.remainingHp, 15000 - 1204 * 10);
  assert.equal(unkillable.leftoverShots, 0);

  // Zero DPS must NOT fall back to 620; perShotDamage should equal bonusDamage only
  const zeroDps = calcRocketSpearShots({ targetHp: 1000, spearLevel: 18, championDps: 0 });
  assert.equal(zeroDps.perShotDamage, ROCKET_SPEAR_DATA[18].bonusDamage);
  assert.equal(zeroDps.shotsAvailable, 8);

  // Zero target HP boundary
  const zeroHp = calcRocketSpearShots({ targetHp: 0, spearLevel: 27, championDps: 620 });
  assert.equal(zeroHp.shotsNeeded, 0);
  assert.equal(zeroHp.canKill, true);
  assert.equal(zeroHp.leftoverShots, 10);
});

test('calcOreUpgradeCost: full costs, bottleneck detection, and boundary cases (fromLevel >= toLevel, zero wars)', () => {
  // Epic 1 -> 27
  const epicFull = calcOreUpgradeCost({ rarity: 'epic', fromLevel: 1, toLevel: 27, leagueId: 'legend', warsPerWeek: 3, warWinRate: 0.6 });
  assert.equal(epicFull.shiny, 56060);
  assert.equal(epicFull.glowy, 3720);
  assert.equal(epicFull.starry, 480);
  assert.equal(epicFull.bottleneck, 'starry');
  assert.ok(epicFull.estimatedDays >= epicFull.daysStarry && epicFull.daysStarry > 0);

  // Common 1 -> 18 (auto defaults to 18 when toLevel omitted)
  const commonFull = calcOreUpgradeCost({ rarity: 'common', fromLevel: 1, leagueId: 'legend' });
  assert.equal(commonFull.toLevel, 18);
  assert.equal(commonFull.shiny, 27260);
  assert.equal(commonFull.glowy, 1920);
  assert.equal(commonFull.starry, 0);
  assert.equal(commonFull.daysStarry, 0);
  assert.notEqual(commonFull.bottleneck, 'starry');

  // Counterexample: fromLevel >= toLevel must return all zeros
  const noopEqual = calcOreUpgradeCost({ rarity: 'epic', fromLevel: 21, toLevel: 21 });
  assert.equal(noopEqual.shiny, 0);
  assert.equal(noopEqual.glowy, 0);
  assert.equal(noopEqual.starry, 0);
  assert.equal(noopEqual.estimatedDays, 0);
  assert.equal(noopEqual.bottleneck, 'none');

  const noopGreater = calcOreUpgradeCost({ rarity: 'common', fromLevel: 18, toLevel: 10 });
  assert.equal(noopGreater.shiny, 0);
  assert.equal(noopGreater.glowy, 0);
  assert.equal(noopGreater.estimatedDays, 0);

  // Zero warsPerWeek must NOT fall back to 3 -> dailyStarry is 0 -> daysStarry is Infinity for epic needing starry
  const noWars = calcOreUpgradeCost({ rarity: 'epic', fromLevel: 18, toLevel: 27, leagueId: 'legend', warsPerWeek: 0 });
  assert.equal(noWars.dailyStarry, 0);
  assert.equal(noWars.daysStarry, Infinity);
  assert.equal(noWars.bottleneck, 'starry');

  // M1 regression: unrounded dailyStarryRaw (9.6/7) gives exact 480 / (9.6/7) = 350 days, not 351 from rounded 1.37
  const exact350 = calcOreUpgradeCost({
    rarity: 'epic',
    fromLevel: 1,
    toLevel: 27,
    leagueId: 'legend',
    warsPerWeek: 1,
    warWinRate: 0.6
  });
  assert.equal(exact350.starry, 480);
  assert.equal(exact350.dailyStarry, 1.37);
  assert.equal(exact350.daysStarry, 350);
  assert.equal(exact350.estimatedDays, 350);
});

test('calcHammerVsPotion: exact 9-day break-even with 6 builders and clear recommendations on both sides', () => {
  // Exact break-even: 6 builders, 120 hammer vs 30 potion => 4 potions * 54h = 216h = 9 days
  const tie = calcHammerVsPotion({ upgradeDays: 9, builders: 6, apprenticeLevel: 0, hammerCost: 120, potionCost: 30 });
  assert.equal(tie.potionSavedHoursPerBuy, 54);
  assert.equal(tie.potionsCountEquivalent, 4);
  assert.equal(tie.potionsEquivalentHours, 216);
  assert.equal(tie.breakEvenDays, 9);
  assert.equal(tie.recommendation, 'tie');
  assert.equal(tie.savedHoursDiff, 0);

  // > 9 days => hammer wins
  const hammer = calcHammerVsPotion({ upgradeDays: 14, builders: 6, apprenticeLevel: 8 });
  assert.equal(hammer.recommendation, 'hammer');
  assert.equal(hammer.apprenticeHoursPerDay, 8);
  assert.equal(hammer.savedHoursDiff, 14 * 24 - 216);
  assert.match(hammer.summary, /学徒/);

  // < 9 days => potion wins
  const potion = calcHammerVsPotion({ upgradeDays: 6, builders: 6 });
  assert.equal(potion.recommendation, 'potion');
  assert.equal(potion.savedHoursDiff, 6 * 24 - 216);

  // 5 builders break-even is 4 * 45h / 24 = 7.5 days
  const fiveBuilders = calcHammerVsPotion({ upgradeDays: 8, builders: 5 });
  assert.equal(fiveBuilders.breakEvenDays, 7.5);
  assert.equal(fiveBuilders.recommendation, 'hammer');

  // Zero upgradeDays must NOT fall back to 10
  const zeroDays = calcHammerVsPotion({ upgradeDays: 0, builders: 6 });
  assert.equal(zeroDays.upgradeDays, 0);
  assert.equal(zeroDays.upgradeHours, 0);
  assert.equal(zeroDays.recommendation, 'potion');
});

test('summarizeVillageTimers: extracts timers from real parsedVillage and handles null/empty safely', () => {
  // Null / undefined / empty object safety
  for (const emptyInput of [null, undefined, {}, { activeUpgrades: [] }]) {
    const emptyRes = summarizeVillageTimers(emptyInput);
    assert.equal(emptyRes.hasVillage, false);
    assert.equal(emptyRes.activeCount, 0);
    assert.equal(emptyRes.maxTimerSeconds, 0);
    assert.equal(emptyRes.totalTimerSeconds, 0);
    assert.deepEqual(emptyRes.topUpgrades, []);
    assert.ok(emptyRes.bookRecommendation.length > 0);
  }

  // Real parsedVillage from SAMPLE_EXPORT_JSON
  const parsed = parseVillageExportJson(SAMPLE_EXPORT_JSON);
  const summary = summarizeVillageTimers(parsed);
  assert.equal(summary.hasVillage, true);
  assert.equal(summary.activeCount, 5);
  assert.equal(summary.maxTimerSeconds, 873697); // 部落城堡 ~10.1天
  assert.equal(summary.topUpgrades.length, 5);
  assert.ok(summary.topUpgrades[0].timerSeconds >= summary.topUpgrades[1].timerSeconds);
  assert.equal(summary.topUpgrades[0].name, '部落城堡');
  assert.match(summary.bookRecommendation, /强烈建议.*部落城堡/);

  // Alias fields (activeTimers / weakDefenses / ownedEquipments) compatibility
  const aliasRes = summarizeVillageTimers({
    townHall: 18,
    activeTimers: [
      { kind: 'hero', name: '弓箭女皇', fromLevel: 99, toLevel: 100, timerSeconds: 86400 * 6 }
    ],
    weakDefenses: [{ name: '防空火箭' }],
    ownedEquipments: [{ key: 'fireball', level: 27 }]
  });
  assert.equal(aliasRes.hasVillage, true);
  assert.equal(aliasRes.activeCount, 1);
  assert.equal(aliasRes.maxTimerSeconds, 86400 * 6);
  assert.match(aliasRes.bookRecommendation, /英雄之书/);
  assert.match(aliasRes.bookRecommendation, /短板防御/);
});
