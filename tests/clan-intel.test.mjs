import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CLASHKING_API_BASE,
  BLACKLIST_CATEGORIES,
  normalizeTag,
  encodeTag,
  parseCoCTime,
  isCwlWar,
  fetchCurrentWarBasic,
  fetchPreviousWars,
  fetchClanMemberJoins,
  fetchClanRecords,
  fetchPlayerJoinLeave,
  fetchClanJoinLeave,
  fetchPlayerWarHits,
  fetchCwlSeasons,
  fetchCwlGroup,
  fetchCwlSeasonArchive,
  fetchPlayerLegendSeason,
  fetchPlayerLegendSeries,
  fetchPlayerLegendHistory,
  fetchClanDonationsSummary,
  clearIntelCache,
  analyzeSpyRisk,
  buildAllianceOverview,
  formatAllianceRecruitText,
  formatInactiveRadarText,
  searchAllianceMembers,
  aggregateClanWars,
  buildClanWarReport,
  formatWarReportText,
  analyzePlayerWarProfile,
  calculateCwlBonus,
  analyzeCwlGroupArchive,
  analyzePlayerLegend,
  buildWarPlanFromWar,
  formatWarPlanText,
  parseDonationImportText,
  analyzeDonations,
  formatDonationReportText
} from '../web/js/core/clan-intel.js';
import {
  SHEET_NAMES,
  buildWarReportXlsxBytes,
  downloadWarReportXlsx
} from '../web/js/core/xlsx-exporter.js';
import {
  SAMPLE_EXPORT_JSON,
  parseVillageExportJson,
  parseOfficialPlayerToVillage
} from '../web/js/core/village-parser.js';

function makeJsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return payload === undefined ? '' : JSON.stringify(payload);
    },
    async json() {
      return payload;
    }
  };
}

test('constants & tag helpers: normalizeTag preserves O, adds #, encodeTag encodes properly', () => {
  assert.equal(CLASHKING_API_BASE, 'https://api.clashk.ing');
  assert.deepEqual(BLACKLIST_CATEGORIES, ['间谍嫌疑', '部落战漏刀', '只收不捐', '恶意退部', '其他违规']);

  assert.equal(normalizeTag('  2ruuuj8jj '), '#2RUUUJ8JJ');
  assert.equal(normalizeTag('#qcl-jjru08'), '#QCLJJRU08');
  assert.equal(normalizeTag('2ROOUJ'), '#2ROOUJ'); // 禁止静默将 O 替换为 0
  assert.equal(normalizeTag('   ###---  '), '');
  assert.equal(normalizeTag(null), '');

  assert.equal(encodeTag('2ruuuj8jj'), '%232RUUUJ8JJ');
  assert.equal(encodeTag(''), '');
});

test('parseCoCTime: parses Supercell compact format, ClashKing microsecond ISO, standard ISO & rejects invalid', () => {
  const sc = parseCoCTime('20261222T062024.000Z');
  assert.ok(sc instanceof Date);
  assert.equal(sc.toISOString(), '2026-12-22T06:20:24.000Z');

  const ck = parseCoCTime('2025-08-29T11:16:28.718000');
  assert.ok(ck instanceof Date);
  assert.equal(ck.toISOString(), '2025-08-29T11:16:28.718Z');

  const std = parseCoCTime('2026-12-23T10:23:46.675Z');
  assert.ok(std instanceof Date);
  assert.equal(std.toISOString(), '2026-12-23T10:23:46.675Z');

  assert.equal(parseCoCTime('not-a-date'), null);
  assert.equal(parseCoCTime(''), null);
  assert.equal(parseCoCTime(null), null);
});

test('fetch wrappers: cover all 8 ClashKing endpoints, 5-min TTL cache, clearIntelCache, 404 & errors', async () => {
  clearIntelCache();
  const calls = [];
  const mockFetch = async (url) => {
    calls.push(url);
    if (url.endsWith('/v2/war/%232RUUUJ8JJ/basic')) {
      return makeJsonResponse({
        clan: { tag: '#2RUUUJ8JJ', publicWarLog: true },
        opponent: { tag: '#2Q2JRRJ0U', publicWarLog: true },
        preparationStartTime: '20261222T062024.000Z',
        endTime: '20261224T052024.000Z',
        type: 'random'
      });
    }
    if (url.includes('/war/%232RUUUJ8JJ/previous?limit=8')) {
      return makeJsonResponse({ items: [{ state: 'warEnded', teamSize: 15 }] });
    }
    if (url.includes('/player/%23QCLJJRU08/join-leave?limit=80')) {
      return makeJsonResponse({ items: [{ name: '小白龙', tag: '#QCLJJRU08', th: 19, clan: '#2RUUUJ8JJ', type: 'join' }] });
    }
    if (url.includes('/clan/%232RUUUJ8JJ/join-leave?limit=80')) {
      return makeJsonResponse({ items: [{ name: '成员A', tag: '#AAA', th: 18, clan: '#2RUUUJ8JJ', type: 'leave' }] });
    }
    if (url.includes('/player/%23QCLJJRU08/warhits?limit=40')) {
      return makeJsonResponse({ items: [{ attacks: [{ stars: 3, destructionPercentage: 100 }] }] });
    }
    if (url.endsWith('/v2/cwl/%232RUUUJ8JJ/seasons')) {
      return makeJsonResponse({ items: [{ season: '2026-12-01', rank: 2, warLeague: { name: 'Master League I' } }] });
    }
    if (url.endsWith('/cwl/%232RUUUJ8JJ/group')) {
      return makeJsonResponse(null, 200);
    }
    if (url.endsWith('/v2/clan/%232RUUUJ8JJ/donations/summary')) {
      return makeJsonResponse({
        from: '2026-12-01T00:00:00.000Z',
        asOf: '2026-12-23T10:00:00.000Z',
        donated: '12500',
        received: '9800',
        observations: 42
      });
    }
    if (url.includes('%23NOTFOUND')) {
      return makeJsonResponse({ detail: 'not found' }, 404);
    }
    if (url.includes('%23SERVERERR')) {
      return makeJsonResponse({ detail: 'boom' }, 502);
    }
    return makeJsonResponse(null, 404);
  };

  // 1. 测试全部 8 个公开接口
  const basic = await fetchCurrentWarBasic('2ruuuj8jj', mockFetch);
  assert.equal(basic.opponent.tag, '#2Q2JRRJ0U');

  // 缓存命中：不区分大小写与有无 #
  const basicCached = await fetchCurrentWarBasic('#2RUUUJ8JJ', mockFetch);
  assert.equal(basicCached.opponent.tag, '#2Q2JRRJ0U');
  assert.equal(calls.length, 1);

  // 清空缓存后重新请求
  clearIntelCache();
  await fetchCurrentWarBasic('#2RUUUJ8JJ', mockFetch);
  assert.equal(calls.length, 2);

  const prevWars = await fetchPreviousWars('#2RUUUJ8JJ', 8, mockFetch);
  assert.equal(prevWars.items.length, 1);

  const playerJL = await fetchPlayerJoinLeave('#QCLJJRU08', 80, mockFetch);
  assert.equal(playerJL.items[0].name, '小白龙');

  const clanJL = await fetchClanJoinLeave('#2RUUUJ8JJ', 80, mockFetch);
  assert.equal(clanJL.items.length, 1);

  const hits = await fetchPlayerWarHits('#QCLJJRU08', 40, mockFetch);
  assert.equal(hits.items.length, 1);

  const seasons = await fetchCwlSeasons('#2RUUUJ8JJ', mockFetch);
  assert.equal(seasons.items[0].rank, 2);

  const group = await fetchCwlGroup('#2RUUUJ8JJ', mockFetch);
  assert.equal(group, null);

  const donSum = await fetchClanDonationsSummary('#2RUUUJ8JJ', mockFetch);
  assert.equal(donSum.donated, 12500);
  assert.equal(donSum.received, 9800);
  assert.equal(donSum.observations, 42);

  // 2. 404 与空标签友好降级，不抛异常
  assert.equal(await fetchCurrentWarBasic('#NOTFOUND', mockFetch), null);
  assert.deepEqual(await fetchPreviousWars('#NOTFOUND', 8, mockFetch), { items: [] });
  assert.deepEqual(await fetchPlayerJoinLeave('', 80, mockFetch), { items: [] });

  // 3. 5xx 与网络异常抛中文说明 Error
  await assert.rejects(() => fetchCurrentWarBasic('#SERVERERR', mockFetch), /HTTP 502/);
  const failingFetch = async () => {
    throw new Error('ECONNRESET');
  };
  await assert.rejects(() => fetchCurrentWarBasic('#NETFAIL', failingFetch), /网络请求失败/);

  const abortFetch = async () => {
    const err = new Error('aborted');
    err.name = 'AbortError';
    throw err;
  };
  await assert.rejects(() => fetchCurrentWarBasic('#TIMEOUT', abortFetch), /超时/);
});

test('analyzeSpyRisk: HIGH on blacklist hit, recent 14d enemy leave, enemy roster; MEDIUM on >=4 hops; LOW otherwise', () => {
  const now = new Date('2026-12-23T12:00:00.000Z');

  // Case 1: 14 天内刚离开敌方部落 -> HIGH + 「疑似战前退部潜伏」
  const spyHigh = analyzeSpyRisk({
    playerTag: '#SPY001',
    enemyClanTag: '#ENEMY99',
    ownClanTag: '#OWN01',
    playerHistory: [
      { name: '潜伏者', tag: '#SPY001', th: 19, time: '2026-12-20T08:00:00.000Z', clan: '#ENEMY99', type: 'leave', clan_name: '敌方精英' },
      { name: '潜伏者', tag: '#SPY001', th: 19, time: '2026-12-20T08:00:10.000Z', clan: '#ENEMY99', type: 'leave', clan_name: '敌方精英' }, // 60s 内重复去噪
      { name: '潜伏者', tag: '#SPY001', th: 18, time: '2026-11-01T08:00:00.000Z', clan: '#OTHER1', type: 'join', clan_name: '路人甲' }
    ],
    now
  });
  assert.equal(spyHigh.riskLevel, 'HIGH');
  assert.equal(spyHigh.playerName, '潜伏者');
  assert.equal(spyHigh.latestTh, 19);
  assert.equal(spyHigh.matchedEnemyEvents.length, 1);
  assert.ok(spyHigh.reasons.some((r) => r.includes('疑似战前退部潜伏')));
  assert.equal(spyHigh.timeline.length, 2);

  // Case 2: 命中本地黑名单（即便历史记录为空）-> HIGH + blacklistHit 联动
  const blHit = analyzeSpyRisk({
    playerTag: 'badguy9',
    playerHistory: [],
    blacklist: [{ id: 'b1', tag: '#BADGUY9', name: '惯犯', category: '间谍嫌疑', reason: '上次大战偷看阵型' }],
    now
  });
  assert.equal(blHit.riskLevel, 'HIGH');
  assert.equal(blHit.blacklistHit?.id, 'b1');
  assert.equal(blHit.playerName, '惯犯');
  assert.ok(blHit.reasons.some((r) => r.includes('黑名单')));

  // Case 3: 在敌方当前成员名单内 -> HIGH
  const inEnemy = analyzeSpyRisk({
    playerTag: '#ENEM02',
    enemyClanTag: '#ENEMY99',
    enemyMemberTags: ['#ENEM01', 'enem02'],
    playerHistory: [],
    now
  });
  assert.equal(inEnemy.riskLevel, 'HIGH');

  // Case 4: 近 30 天跳槽 >= 4 次但无敌方记录 -> MEDIUM
  const hopper = analyzeSpyRisk({
    playerTag: '#HOP4',
    enemyClanTag: '#ENEMY99',
    playerHistory: [
      { name: '跳槽王', tag: '#HOP4', th: 17, time: '2026-12-22T10:00:00Z', clan: '#C4', type: 'join', clan_name: '四号部' },
      { name: '跳槽王', tag: '#HOP4', th: 17, time: '2026-12-15T10:00:00Z', clan: '#C3', type: 'join', clan_name: '三号部' },
      { name: '跳槽王', tag: '#HOP4', th: 17, time: '2026-12-08T10:00:00Z', clan: '#C2', type: 'join', clan_name: '二号部' },
      { name: '跳槽王', tag: '#HOP4', th: 17, time: '2026-12-01T10:00:00Z', clan: '#C1', type: 'join', clan_name: '一号部' }
    ],
    now
  });
  assert.equal(hopper.riskLevel, 'MEDIUM');
  assert.equal(hopper.recent30dHops, 4);

  // Case 5: 正常老成员且超出 25 条历史自动截断 -> LOW
  const manyOldEvents = Array.from({ length: 30 }, (_, idx) => ({
    name: '稳健玩家',
    tag: '#SAFE1',
    th: 18,
    time: new Date(Date.UTC(2025, 0, idx + 1)).toISOString(),
    clan: `#OLD${idx}`,
    type: 'join',
    clan_name: `旧部${idx}`
  }));
  const safe = analyzeSpyRisk({
    playerTag: '#SAFE1',
    enemyClanTag: '#ENEMY99',
    playerHistory: manyOldEvents,
    now
  });
  assert.equal(safe.riskLevel, 'LOW');
  assert.equal(safe.recent30dHops, 0);
  assert.equal(safe.timeline.length, 25);
});

test('aggregateClanWars & formatWarReportText: handles own clan on both clan and opponent sides & tracks missed attacks', () => {
  const wars = [
    // 场次 1（较新）：自家在 opponent 侧，获胜
    {
      state: 'warEnded',
      teamSize: 15,
      attacksPerMember: 2,
      endTime: '20261220T100000.000Z',
      clan: {
        tag: '#OPP01',
        name: '对手甲',
        stars: 40,
        destructionPercentage: 91.5,
        attacks: 28,
        members: []
      },
      opponent: {
        tag: '#OWN88',
        name: '梦回大唐',
        stars: 43,
        destructionPercentage: 96.4,
        attacks: 29,
        members: [
          {
            tag: '#P1',
            name: '三星哥',
            townhallLevel: 19,
            mapPosition: 1,
            attacks: [
              { stars: 3, destructionPercentage: 100 },
              { stars: 3, destructionPercentage: 100 }
            ]
          },
          {
            tag: '#P2',
            name: '漏刀侠',
            townhallLevel: 18,
            mapPosition: 2,
            attacks: [{ stars: 2, destructionPercentage: 85 }] // 漏 1 刀
          }
        ]
      }
    },
    // 场次 2（较旧）：自家在 clan 侧，战败
    {
      state: 'warEnded',
      teamSize: 15,
      attacksPerMember: 2,
      endTime: '20261215T100000.000Z',
      clan: {
        tag: '#OWN88',
        name: '梦回大唐',
        stars: 39,
        destructionPercentage: 89.2,
        attacks: 27,
        members: [
          {
            tag: '#P1',
            name: '三星哥',
            townhallLevel: 19,
            mapPosition: 1,
            attacks: [
              { stars: 3, destructionPercentage: 100 },
              { stars: 2, destructionPercentage: 92 }
            ]
          },
          {
            tag: '#P2',
            name: '漏刀侠',
            townhallLevel: 18,
            mapPosition: 2,
            attacks: [] // 漏 2 刀
          }
        ]
      },
      opponent: {
        tag: '#OPP02',
        name: '对手乙',
        stars: 42,
        destructionPercentage: 94.0,
        attacks: 30,
        members: []
      }
    }
  ];

  const summary = aggregateClanWars(wars, '#OWN88');
  assert.equal(summary.clanName, '梦回大唐');
  assert.equal(summary.clanTag, '#OWN88');
  assert.equal(summary.warCount, 2);
  assert.equal(summary.wins, 1);
  assert.equal(summary.losses, 1);
  assert.equal(summary.ties, 0);
  assert.equal(summary.winRate, 50);
  assert.equal(summary.streak, 1);
  assert.equal(summary.warCards[0].side, 'opponent');
  assert.equal(summary.warCards[0].opponentName, '对手甲');

  const p1 = summary.members.find((m) => m.tag === '#P1');
  const p2 = summary.members.find((m) => m.tag === '#P2');
  assert.equal(summary.members[0].tag, '#P1'); // 三星率高的排第一
  assert.equal(p1.actualAttacks, 4);
  assert.equal(p1.missedAttacks, 0);
  assert.equal(p1.triples, 3);
  assert.equal(p1.tripleRate, 75);

  assert.equal(p2.expectedAttacks, 4);
  assert.equal(p2.actualAttacks, 1);
  assert.equal(p2.missedAttacks, 3);

  const missedReport = formatWarReportText(summary, 'missed');
  assert.match(missedReport, /漏刀侠.*漏 3 刀/);
  assert.doesNotMatch(missedReport, /三星哥/);

  const mvpReport = formatWarReportText(summary, 'mvp');
  assert.match(mvpReport, /三星哥.*75%/);

  // 空数据边界
  const emptySummary = aggregateClanWars([], '#OWN88');
  assert.equal(emptySummary.warCount, 0);
  assert.equal(emptySummary.winRate, 0);
});

test('analyzePlayerWarProfile: computes rates, verdicts, and degrades safely on empty input', () => {
  const now = new Date('2026-12-23T12:00:00.000Z');
  const warHits = [
    {
      war_data: { endTime: '20261218T023309.000Z', clan: { name: '梦回大唐' }, opponent: { name: '对手A' } },
      member_data: { tag: '#QCLJJRU08', name: '小白龙', townhallLevel: 19, mapPosition: 5 },
      attacks: [
        { stars: 3, destructionPercentage: 100, duration: 110, fresh: true, defender: { name: '敌1', tag: '#D1', townhallLevel: 19, mapPosition: 5 } },
        { stars: 3, destructionPercentage: 100, duration: 105, fresh: false, defender: { name: '敌2', tag: '#D2', townhallLevel: 19, mapPosition: 4 } }
      ]
    },
    {
      war_data: { endTime: '20261214T023309.000Z', clan: { name: '梦回大唐' }, opponent: { name: '对手B' } },
      member_data: { tag: '#QCLJJRU08', name: '小白龙', townhallLevel: 19, mapPosition: 5 },
      attacks: [
        { stars: 3, destructionPercentage: 100, duration: 120, fresh: true, defender: { name: '敌3', tag: '#D3', townhallLevel: 19, mapPosition: 6 } },
        { stars: 2, destructionPercentage: 88, duration: 140, fresh: true, defender: { name: '敌4', tag: '#D4', townhallLevel: 19, mapPosition: 3 } }
      ]
    }
  ];
  const profile = analyzePlayerWarProfile(warHits, [], now);
  assert.equal(profile.playerName, '小白龙');
  assert.equal(profile.latestTh, 19);
  assert.equal(profile.totalAttacks, 4);
  assert.equal(profile.tripleRate, 75);
  assert.equal(profile.twoStarRate, 25);
  assert.equal(profile.oneOrZeroRate, 0);
  assert.equal(profile.avgStars, 2.75);
  assert.ok(profile.tags.includes('三星主力'));
  assert.match(profile.verdict, /强烈推荐/);

  // 无数据安全降级
  const emptyProfile = analyzePlayerWarProfile([], [], now);
  assert.equal(emptyProfile.totalAttacks, 0);
  assert.equal(emptyProfile.avgStars, 0);
  assert.equal(emptyProfile.tripleRate, 0);
  assert.ok(emptyProfile.tags.includes('暂无公开战绩'));
});

test('calculateCwlBonus: ranks live CWL members by full attendance -> stars -> destruction & supports null group fallback', () => {
  const seasons = [
    {
      season: '2026-12-01',
      state: 'ended',
      warSize: 30,
      warLeague: { id: 48000015, name: 'Master League I' },
      rank: 2,
      stars: 611,
      destruction: 655.47,
      rounds: { won: 5, tied: 0, lost: 2 }
    },
    {
      season: '2026-11-01',
      state: 'ended',
      warSize: 30,
      warLeague: { id: 48000014, name: 'Master League II' },
      rank: 1,
      stars: 640,
      destruction: 680.1,
      rounds: { won: 6, tied: 0, lost: 1 }
    }
  ];

  // 无实时 groupData 降级展示历届战绩
  const offline = calculateCwlBonus(seasons, null, 6);
  assert.equal(offline.hasLiveGroup, false);
  assert.equal(offline.leagueName, 'Master League I');
  assert.equal(offline.rank, 2);
  assert.equal(offline.seasonsSummary.length, 2);
  assert.deepEqual(offline.recommendedList, []);

  // 有实时 groupData 按满勤 > 星数 > 摧毁率排序
  const liveGroup = {
    season: '2026-12',
    clanTag: '#OWN88',
    wars: [
      {
        state: 'warEnded',
        attacksPerMember: 1,
        clan: {
          tag: '#OWN88',
          members: [
            { tag: '#A', name: '满勤第一', townhallLevel: 19, attacks: [{ stars: 3, destructionPercentage: 100 }] },
            { tag: '#B', name: '漏刀高星', townhallLevel: 19, attacks: [{ stars: 3, destructionPercentage: 100 }] },
            { tag: '#C', name: '满勤第二', townhallLevel: 18, attacks: [{ stars: 2, destructionPercentage: 95 }] }
          ]
        },
        opponent: { tag: '#E1', members: [] }
      },
      {
        state: 'warEnded',
        attacksPerMember: 1,
        clan: {
          tag: '#OWN88',
          members: [
            { tag: '#A', name: '满勤第一', townhallLevel: 19, attacks: [{ stars: 3, destructionPercentage: 100 }] },
            { tag: '#B', name: '漏刀高星', townhallLevel: 19, attacks: [] }, // 漏 1 刀
            { tag: '#C', name: '满勤第二', townhallLevel: 18, attacks: [{ stars: 3, destructionPercentage: 100 }] }
          ]
        },
        opponent: { tag: '#E2', members: [] }
      }
    ]
  };

  const live = calculateCwlBonus(seasons, liveGroup, 2);
  assert.equal(live.hasLiveGroup, true);
  assert.equal(live.recommendedList.length, 2);
  assert.equal(live.recommendedList[0].name, '满勤第一');
  assert.equal(live.recommendedList[1].name, '满勤第二'); // 满勤优先于漏刀
});

test('buildWarPlanFromWar & formatWarPlanText: imports own members sorted by mapPosition and formats clean report', () => {
  const war = {
    clan: { tag: '#OPP', name: '敌方', members: [{ tag: '#X', name: '敌1', mapPosition: 1, townhallLevel: 19 }] },
    opponent: {
      tag: '#OWN88',
      name: '梦回大唐',
      members: [
        { tag: '#M3', name: '三号位', mapPosition: 3, townhallLevel: 18 },
        { tag: '#M1', name: '一号位', mapPosition: 1, townhallLevel: 19 },
        { tag: '#M2', name: '二号位', mapPosition: 2, townhallLevel: 19 }
      ]
    }
  };

  const plans = buildWarPlanFromWar(war, '#OWN88');
  assert.equal(plans.length, 3);
  assert.deepEqual(plans.map((p) => p.pos), [1, 2, 3]);
  assert.equal(plans[0].memberName, '一号位');
  assert.equal(plans[0].status, 'pending');

  plans[0].status = 'tripled';
  plans[0].armyNote = '雷电飞龙';
  plans[1].status = 'cleanup';
  plans[1].tacticNote = '补 4 号';

  const text = formatWarPlanText(plans, '梦回大唐');
  assert.match(text, /梦回大唐 部落战排兵指令/);
  assert.match(text, /✅ \[已三星\] 1号 一号位/);
  assert.match(text, /配兵：雷电飞龙/);
  assert.match(text, /🟠 \[待补刀\] 2号 二号位/);
  assert.match(text, /⏳ \[待出刀\] 3号 三号位/);
});

test('parseDonationImportText, analyzeDonations & formatDonationReportText: handles multi-format text and zero-received without NaN/Infinity', () => {
  const raw = `
昵称 捐兵 收兵
#P01 纯捐大佬 1200 0
零捐白嫖,0,800
暗夜 骑士 1 650 500 副首领
#P04\t稳健成员\t400\t450
零零成员 0 0

  `;
  const parsed = parseDonationImportText(raw);
  assert.equal(parsed.length, 5);
  assert.equal(parsed[0].tag, '#P01');
  assert.equal(parsed[0].name, '纯捐大佬');
  assert.equal(parsed[0].donated, 1200);
  assert.equal(parsed[0].received, 0);
  assert.equal(parsed[2].name, '暗夜 骑士 1');
  assert.equal(parsed[2].note, '副首领');

  const analysis = analyzeDonations(parsed, 500);
  assert.equal(analysis.totalDonated, 2250);
  assert.equal(analysis.totalReceived, 1750);
  assert.equal(analysis.qualifiedCount, 2);
  assert.equal(analysis.warningCount, 1);

  const pureDonor = analysis.rows.find((r) => r.name === '纯捐大佬');
  assert.equal(Number.isFinite(pureDonor.ratio), true);
  assert.equal(pureDonor.qualified, true);
  assert.equal(pureDonor.statusLabel, '达标');

  const freeloader = analysis.rows.find((r) => r.name === '零捐白嫖');
  assert.equal(freeloader.qualified, false);
  assert.equal(freeloader.statusLabel, '只收不捐预警');

  const zeroBoth = analysis.rows.find((r) => r.name === '零零成员');
  assert.equal(zeroBoth.ratio, 0);
  assert.equal(zeroBoth.statusLabel, '偏低');

  // 全部 0 收兵时 avgRatio 也不出现 Infinity/NaN
  const allZeroRecv = analyzeDonations([{ name: '独捐', donated: 600, received: 0 }], 500);
  assert.equal(Number.isFinite(allZeroRecv.avgRatio), true);

  const report = formatDonationReportText(analysis, 500);
  assert.match(report, /纯捐大佬/);
  assert.match(report, /零捐白嫖/);
  assert.match(report, /只收不捐预警/);
});

/**
 * 简易 ZIP (STORE) 解析器，用于在 Node 单测中逐字节验证 .xlsx 压缩包与 CRC32。
 */
function parseStoredZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8');
  const files = new Map();
  let offset = 0;

  while (offset + 4 <= bytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034B50) break;
    const method = view.getUint16(offset + 8, true);
    assert.equal(method, 0, 'XLSX ZIP entry must use STORE (method 0)');
    const compSize = view.getUint32(offset + 18, true);
    const uncompSize = view.getUint32(offset + 22, true);
    assert.equal(compSize, uncompSize);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    const dataStart = nameStart + nameLen + extraLen;
    const content = decoder.decode(bytes.subarray(dataStart, dataStart + compSize));
    files.set(name, content);
    offset = dataStart + compSize;
  }

  // 确认后面跟着 Central Directory 与 EOCD
  assert.equal(view.getUint32(offset, true), 0x02014B50, 'Central Directory header missing');
  const eocdSig = view.getUint32(bytes.length - 22, true);
  assert.equal(eocdSig, 0x06054B50, 'EOCD record missing');
  assert.equal(view.getUint16(bytes.length - 12, true), files.size, 'EOCD entry count mismatch');
  return files;
}

test('isCwlWar & new ClashKing endpoints: distinguishes CWL vs regular wars, default limit=60, safe fallbacks', async () => {
  // 1. isCwlWar 判定规则
  assert.equal(isCwlWar({ state: 'warEnded', teamSize: 15, attacksPerMember: 2 }), false);
  assert.equal(isCwlWar({ state: 'warEnded', teamSize: 30, tag: '#CWLTAG1' }), true); // 无 attacksPerMember 的 CWL 轮次
  assert.equal(isCwlWar({ state: 'warEnded', teamSize: 30, warStartTime: '20261202T080000.000Z' }), true);
  assert.equal(isCwlWar({ state: 'warEnded', teamSize: 15, attacksPerMember: 1 }), true);
  assert.equal(isCwlWar(null), false);

  // 2. 新接口与默认 limit=60 测试
  clearIntelCache();
  const seenUrls = [];
  const mockFetch = async (url) => {
    seenUrls.push(url);
    if (url.includes('/war/%23CLAN1/previous?limit=60')) {
      return makeJsonResponse({ items: [{ state: 'warEnded', teamSize: 15, attacksPerMember: 2 }] });
    }
    if (url.endsWith('/v2/clan/%23CLAN1/member-joins')) {
      return makeJsonResponse({
        clanTag: '#CLAN1',
        observedAt: '2026-12-23T09:00:00Z',
        items: [{ playerTag: '#P1', name: '队长', townHallLevel: 19, joinedAt: '2025-06-01T00:00:00Z' }]
      });
    }
    if (url.endsWith('/v2/clan/%23CLAN1/records')) {
      return makeJsonResponse({ clanPoints: 52100, warWinStreak: 18 });
    }
    if (url.includes('%23ERRCLAN')) {
      return makeJsonResponse({ detail: 'boom' }, 500);
    }
    return makeJsonResponse(null, 404);
  };

  // 省略 limit 时默认 limit=60
  const prevDefault = await fetchPreviousWars('#CLAN1', mockFetch);
  assert.equal(prevDefault.items.length, 1);
  assert.ok(seenUrls[0].includes('limit=60'));

  const joins = await fetchClanMemberJoins('#CLAN1', mockFetch);
  assert.equal(joins.clanTag, '#CLAN1');
  assert.equal(joins.observedAt, '2026-12-23T09:00:00Z');
  assert.equal(joins.items.length, 1);

  const records = await fetchClanRecords('#CLAN1', mockFetch);
  assert.equal(records.clanPoints, 52100);
  assert.equal(records.warWinStreak, 18);

  // 缓存命中不再重复发请求
  await fetchClanMemberJoins('clan1', mockFetch);
  await fetchClanRecords('clan1', mockFetch);
  assert.equal(seenUrls.length, 3);

  // 404 与 500 安全降级不抛异常
  assert.deepEqual(await fetchClanMemberJoins('#MISS', mockFetch), { clanTag: '#MISS', items: [] });
  assert.deepEqual(await fetchClanMemberJoins('#ERRCLAN', mockFetch), { clanTag: '#ERRCLAN', items: [] });
  assert.equal(await fetchClanRecords('#MISS', mockFetch), null);
  assert.equal(await fetchClanRecords('#ERRCLAN', mockFetch), null);
});

test('aggregateClanWars: CWL 1-attack accuracy, trueAvgStars=2.83 (17/18 triples), avgDefenseStars, netStarDiff & latestRounds', () => {
  // 构造 18 场 CWL（无 attacksPerMember，带 tag 与 warStartTime）：
  // - 7 场在 2026-12（当季），11 场在 2026-11（上季）
  // - #ACE 出战 18 场，前 17 场全 3 星 100%，第 18 场漏 1 刀 -> expected=18, actual=17, missed=1, avgStars=3, trueAvgStars=2.83
  //   防守：每场均被敌方打出 2 星 -> avgDefenseStars=2, netStarDiff=0.83
  // - #FULL 出战 18 场，每场 1 刀（含 3/2/1/0 星分布），0 漏刀，且已离部
  const cwlWars = [];
  for (let i = 0; i < 18; i += 1) {
    const isDec = i < 7;
    const day = String((isDec ? 7 - i : 11 - (i - 7))).padStart(2, '0');
    const month = isDec ? '12' : '11';
    const warStartTime = `2026${month}${day}T080000.000Z`;
    const endTime = `2026${month}${day}T200000.000Z`;

    const aceAttacks = i === 17 ? [] : [{ stars: 3, destructionPercentage: 100 }];
    const fullStar = i < 9 ? 3 : (i < 14 ? 2 : (i < 16 ? 1 : 0)); // 9三、5二、2一、2零
    const fullDest = fullStar === 3 ? 100 : (fullStar === 2 ? 80 : (fullStar === 1 ? 55 : 40));

    cwlWars.push({
      tag: `#CWL_${i + 1}`,
      state: 'warEnded',
      teamSize: 30,
      warStartTime,
      endTime,
      // 刻意省略 attacksPerMember，模拟 ClashKing 真实返回
      clan: {
        tag: '#OWN88',
        name: '梦回大唐',
        stars: 75,
        destructionPercentage: 88.5,
        attacks: 29,
        members: [
          {
            tag: '#ACE',
            name: '王牌主力',
            townhallLevel: 19,
            attacks: aceAttacks,
            bestOpponentAttack: { stars: 2, destructionPercentage: 78 }
          },
          {
            tag: '#FULL',
            name: '前任老将',
            townhallLevel: 18,
            attacks: [{ stars: fullStar, destructionPercentage: fullDest }],
            bestOpponentAttack: i % 2 === 0 ? { stars: 3, destructionPercentage: 100 } : undefined
          }
        ]
      },
      opponent: {
        tag: `#OPP_${i + 1}`,
        name: `联赛对手${i + 1}`,
        stars: 70,
        destructionPercentage: 84.0,
        attacks: 30,
        members: []
      }
    });
  }

  // 再混入 1 场普通部落战，验证 warType: 'cwl' 会彻底剔除普通战
  const mixedWars = [
    ...cwlWars,
    {
      state: 'warEnded',
      teamSize: 15,
      attacksPerMember: 2,
      endTime: '20261220T120000.000Z',
      clan: {
        tag: '#OWN88',
        name: '梦回大唐',
        stars: 44,
        destructionPercentage: 98,
        attacks: 30,
        members: [
          {
            tag: '#ACE',
            name: '王牌主力',
            townhallLevel: 19,
            attacks: [{ stars: 3, destructionPercentage: 100 }, { stars: 3, destructionPercentage: 100 }],
            bestOpponentAttack: { stars: 1, destructionPercentage: 60 }
          }
        ]
      },
      opponent: { tag: '#REGOPP', name: '普通对手', stars: 40, destructionPercentage: 90, attacks: 30, members: [] }
    }
  ];

  const inClanSet = new Set(['#ACE']);
  const joinedAtMap = new Map([['#ACE', '2025-01-15']]);

  const cwlAgg = aggregateClanWars(mixedWars, '#OWN88', {
    warType: 'cwl',
    inClanSet,
    joinedAtMap
  });

  assert.equal(cwlAgg.warCount, 18); // 普通战已剔除
  assert.equal(cwlAgg.latestSeasonMonth, '2026-12');
  assert.equal(cwlAgg.warCards.every((c) => c.attacksPerMember === 1 && c.isCwl === true), true);

  const ace = cwlAgg.members.find((m) => m.tag === '#ACE');
  assert.equal(ace.clanTag, '#OWN88');
  assert.equal(ace.inClan, true);
  assert.equal(ace.joinedAt, '2025-01-15');
  assert.equal(ace.latestRounds, 7); // 仅 2026-12 的 7 轮
  assert.equal(ace.warsParticipated, 18);
  assert.equal(ace.expectedAttacks, 18);
  assert.equal(ace.actualAttacks, 17);
  assert.equal(ace.missedAttacks, 1);
  assert.equal(ace.totalStars, 51);
  assert.equal(ace.triples, 17);
  assert.equal(ace.tripleRate, 100);
  assert.equal(ace.avgStars, 3);
  assert.equal(ace.trueAvgStars, 2.83); // 51 / 18 = 2.8333 -> 2.83
  assert.equal(ace.defenseWars, 18);
  assert.equal(ace.totalDefenseStars, 36);
  assert.equal(ace.avgDefenseStars, 2);
  assert.equal(ace.netStarDiff, 0.83); // 2.83 - 2.00
  assert.equal(ace.avgDestruction, 100);
  assert.equal(ace.note, '漏1刀');

  const full = cwlAgg.members.find((m) => m.tag === '#FULL');
  assert.equal(full.inClan, false);
  assert.equal(full.expectedAttacks, 18);
  assert.equal(full.actualAttacks, 18);
  assert.equal(full.missedAttacks, 0); // 1 刀/轮，全勤记 0 漏刀！
  assert.equal(full.triples, 9);
  assert.equal(full.tripleRate, 50);
  assert.equal(full.twoStars, 5);
  assert.equal(full.twoStarRate, 27.8);
  assert.equal(full.oneStars, 2);
  assert.equal(full.oneStarRate, 11.1);
  assert.equal(full.zeroStars, 2);
  assert.equal(full.zeroStarRate, 11.1);
  assert.equal(full.totalDefenseStars, 27); // 9 场被三星 + 9 场未被攻打(0)
  assert.equal(full.avgDefenseStars, 1.5);
  assert.equal(full.trueAvgStars, 2.17); // 39 / 18 = 2.1667 -> 2.17
  assert.equal(full.netStarDiff, 0.67);
  assert.equal(full.note, '已离部');
});

test('buildClanWarReport & buildWarReportXlsxBytes: separates regular/CWL, builds 8 valid Chinese sheets with PK header', () => {
  const wars = [
    // 普通部落战（2刀/场）
    {
      state: 'warEnded',
      teamSize: 15,
      attacksPerMember: 2,
      endTime: '20261221T100000.000Z',
      clan: {
        tag: '#OWN88',
        name: '梦回大唐',
        stars: 44,
        destructionPercentage: 97.5,
        attacks: 29,
        members: [
          {
            tag: '#P1',
            name: '王牌<测试>&"1"',
            townhallLevel: 19,
            attacks: [
              { stars: 3, destructionPercentage: 100 },
              { stars: 3, destructionPercentage: 100 }
            ],
            bestOpponentAttack: { stars: 2, destructionPercentage: 82 }
          },
          {
            tag: '#P2',
            name: '离部老哥',
            townhallLevel: 18,
            attacks: [{ stars: 1, destructionPercentage: 62 }],
            bestOpponentAttack: { stars: 3, destructionPercentage: 100 }
          }
        ]
      },
      opponent: { tag: '#E1', name: '常规对手', stars: 40, destructionPercentage: 91.2, attacks: 30, members: [] }
    },
    // CWL 联赛战（无 attacksPerMember，带 tag & warStartTime -> 1刀/轮）
    {
      tag: '#CWLROUND1',
      state: 'warEnded',
      teamSize: 30,
      warStartTime: '20261205T080000.000Z',
      endTime: '20261206T080000.000Z',
      clan: {
        tag: '#OWN88',
        name: '梦回大唐',
        stars: 82,
        destructionPercentage: 92.4,
        attacks: 30,
        members: [
          {
            tag: '#P1',
            name: '王牌<测试>&"1"',
            townhallLevel: 19,
            attacks: [{ stars: 3, destructionPercentage: 100 }],
            bestOpponentAttack: { stars: 2, destructionPercentage: 85 }
          }
        ]
      },
      opponent: { tag: '#E2', name: '联赛对手', stars: 75, destructionPercentage: 86.1, attacks: 29, members: [] }
    }
  ];

  const report = buildClanWarReport({
    wars,
    ownClanTag: '#OWN88',
    memberJoins: {
      clanTag: '#OWN88',
      observedAt: '2026-12-23T08:00:00Z',
      items: [
        { playerTag: '#P1', name: '王牌<测试>&"1"', townHallLevel: 19, joinedAt: '2025-03-10T10:00:00Z' },
        { playerTag: '#P3', name: '刚入部萌新', townHallLevel: 17, joinedAt: '2026-12-22T10:00:00Z' }
      ]
    },
    records: { clanPoints: 51200, warWinStreak: 14 },
    cwlSeasons: [
      {
        season: '2026-12-01',
        warSize: 30,
        warLeague: { name: 'Master League I' },
        rank: 2,
        stars: 615,
        rounds: { won: 5, tied: 0, lost: 2 }
      }
    ]
  });

  assert.equal(report.clanTag, '#OWN88');
  assert.equal(report.clanName, '梦回大唐');
  assert.equal(report.totalFetched, 2);
  assert.equal(report.hasLiveRoster, true);
  assert.equal(report.currentMemberCount, 2);
  assert.equal(report.regular.warCount, 1);
  assert.equal(report.cwl.warCount, 1);
  assert.equal(report.cwl.members[0].missedAttacks, 0);

  // combined 含 #P1（双赛制）、#P2（仅普通战+已离部）、#P3（在部未参战）
  assert.equal(report.combined.length, 3);
  const p2Comb = report.combined.find((m) => m.tag === '#P2');
  assert.equal(p2Comb.inClan, false);
  assert.equal(p2Comb.regMissed, 1);
  assert.equal(p2Comb.regTrueAvgStars, 0.5);
  assert.equal(p2Comb.regNetDiff, -2.5);
  const p3Comb = report.combined.find((m) => m.tag === '#P3');
  assert.equal(p3Comb.inClan, true);
  assert.equal(p3Comb.totalWars, 0);
  assert.equal(p3Comb.overallTrueAvgStars, 0);

  // 无 memberJoins 时 currentRoster 自动回退取最近一场战争成员
  const fallbackReport = buildClanWarReport({ wars, ownClanTag: '#OWN88' });
  assert.equal(fallbackReport.hasLiveRoster, false);
  assert.equal(fallbackReport.currentRoster.length, 2);

  // 生成 .xlsx 二进制字节流并校验 ZIP 头、8 张工作表与 XML 结构
  const bytes = buildWarReportXlsxBytes(report);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes[0], 0x50); // P
  assert.equal(bytes[1], 0x4B); // K
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);

  const zipFiles = parseStoredZip(bytes);
  assert.ok(zipFiles.has('[Content_Types].xml'));
  assert.ok(zipFiles.has('_rels/.rels'));
  assert.ok(zipFiles.has('xl/workbook.xml'));
  assert.ok(zipFiles.has('xl/_rels/workbook.xml.rels'));
  assert.ok(zipFiles.has('xl/styles.xml'));

  const workbookXml = zipFiles.get('xl/workbook.xml');
  const expectedNames = [
    '说明',
    '部落概览',
    'CWL上场人员',
    '当前成员',
    '普通战统计',
    '联赛战统计',
    '综合对比',
    '普通战上场人员'
  ];
  assert.deepEqual(SHEET_NAMES, expectedNames);

  let lastPos = -1;
  expectedNames.forEach((name, idx) => {
    const sheetPath = `xl/worksheets/sheet${idx + 1}.xml`;
    assert.ok(zipFiles.has(sheetPath), `Missing ${sheetPath}`);
    const sheetXml = zipFiles.get(sheetPath);
    assert.ok(sheetXml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'));
    assert.ok(sheetXml.includes('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'));
    assert.ok(sheetXml.includes('</worksheet>'));
    assert.doesNotMatch(sheetXml, />NaN<|>Infinity</);

    const needle = `name="${name}" sheetId="${idx + 1}" r:id="rId${idx + 1}"`;
    const pos = workbookXml.indexOf(needle);
    assert.ok(pos > lastPos, `Sheet ${name} missing or out of order in workbook.xml`);
    lastPos = pos;
  });

  // 确认特殊 XML 字符被安全转义，且第 5/6 表第 5 列标题准确区分
  const sheet5 = zipFiles.get('xl/worksheets/sheet5.xml');
  const sheet6 = zipFiles.get('xl/worksheets/sheet6.xml');
  assert.ok(sheet5.includes('近5场上场'));
  assert.ok(sheet6.includes('当季上场轮数'));
  assert.ok(sheet5.includes('王牌&lt;测试&gt;&amp;&quot;1&quot;'));
  assert.ok(sheet5.includes('真实平均星'));
  assert.ok(sheet5.includes('攻防平均星差'));

  // 空数据报表也可安全生成合法 .xlsx，且 downloadWarReportXlsx 在 Node 环境无 DOM 不抛错
  const emptyBytes = downloadWarReportXlsx(buildClanWarReport({ wars: [] }), 'empty.xlsx');
  assert.equal(emptyBytes[0], 0x50);
  assert.equal(emptyBytes[1], 0x4B);
  const emptyZip = parseStoredZip(emptyBytes);
  assert.equal(emptyZip.size, 13); // 5 core xmls + 8 sheets
});

test('Phase 2 fetch wrappers: CWL archive & Legend season/series/history with caching & 404/error fallbacks', async () => {
  clearIntelCache();
  const calls = [];
  const mockFetch = async (url) => {
    calls.push(url);
    if (url.endsWith('/cwl/%232RUUUJ8JJ/2026-12-01')) {
      return makeJsonResponse({ state: 'ended', season: '2026-12-01', clans: [], rounds: [] });
    }
    if (url.endsWith('/v2/player/%23QUCRRQJPJ/legend/season')) {
      return makeJsonResponse({
        seasonStart: '2026-12-21T05:00:00.000Z',
        seasonEnd: '2027-01-18T05:00:00.000Z',
        armyShareCodes: ['codeA'],
        stats: { attacks: 16, defenses: 20, attackTriples: 15, defenseTriples: 11, averageOffense: 39.375, averageDefense: -33.55 }
      });
    }
    if (url.endsWith('/v2/player/%23QUCRRQJPJ/legend/series')) {
      return makeJsonResponse({ tag: '#QUCRRQJPJ', items: [{ day: '2026-12-22', attacks: 8, defenses: 8, attackTrophies: 280, defenseTrophies: -240 }] });
    }
    if (url.endsWith('/v2/player/%23QUCRRQJPJ/legend-history')) {
      return makeJsonResponse({ items: [{ season: 'v2-2026-11-23T05:00:00Z', trophies: 6044, name: 'LegendKing' }] });
    }
    if (url.includes('%23ERR500')) {
      return makeJsonResponse({ detail: 'error' }, 500);
    }
    return makeJsonResponse(null, 404);
  };

  const archive = await fetchCwlSeasonArchive('#2RUUUJ8JJ', '2026-12-01', mockFetch);
  assert.equal(archive.season, '2026-12-01');
  const season = await fetchPlayerLegendSeason('#QUCRRQJPJ', mockFetch);
  assert.equal(season.stats.attacks, 16);
  const series = await fetchPlayerLegendSeries('#QUCRRQJPJ', mockFetch);
  assert.equal(series.items.length, 1);
  const history = await fetchPlayerLegendHistory('#QUCRRQJPJ', mockFetch);
  assert.equal(history.items.length, 1);

  // 缓存命中
  await fetchCwlSeasonArchive('2ruuuj8jj', '2026-12-01', mockFetch);
  await fetchPlayerLegendSeason('qucrrqjpj', mockFetch);
  await fetchPlayerLegendSeries('qucrrqjpj', mockFetch);
  await fetchPlayerLegendHistory('qucrrqjpj', mockFetch);
  assert.equal(calls.length, 4);

  // 404 / 空入参友好降级不抛错；传奇 3 接口遇到 HTTP 5xx / 断网 / 超时必须 reject（I8）
  assert.equal(await fetchCwlSeasonArchive('#MISS', '2026-12-01', mockFetch), null);
  assert.equal(await fetchCwlSeasonArchive('#2RUUUJ8JJ', '', mockFetch), null);
  assert.equal(await fetchPlayerLegendSeason('#MISS', mockFetch), null);
  assert.deepEqual(await fetchPlayerLegendSeries('#MISS', mockFetch), { tag: '#MISS', items: [] });
  assert.deepEqual(await fetchPlayerLegendHistory('#MISS', mockFetch), { items: [] });

  await assert.rejects(() => fetchPlayerLegendSeason('#ERR500', mockFetch), /HTTP 500/);
  await assert.rejects(() => fetchPlayerLegendSeries('#ERR500', mockFetch), /HTTP 500/);
  await assert.rejects(() => fetchPlayerLegendHistory('#ERR500', mockFetch), /HTTP 500/);

  const netErrFetch = async () => {
    throw new Error('ECONNRESET');
  };
  await assert.rejects(() => fetchPlayerLegendSeason('#NETERR', netErrFetch), /网络请求失败/);
  await assert.rejects(() => fetchPlayerLegendSeries('#NETERR', netErrFetch), /网络请求失败/);
  await assert.rejects(() => fetchPlayerLegendHistory('#NETERR', netErrFetch), /网络请求失败/);
});

test('analyzeCwlGroupArchive: 8-clan standings (+10 win bonus), promotion/demotion zones, medals & R1~R7 substitution matrix', () => {
  assert.equal(analyzeCwlGroupArchive(null, '#OWN'), null);

  // 构造 8 部落小组赛：重点验证
  // - #C1 (冠军队): 2 场全胜，每场进攻 70★ -> attackStars=140, winBonusStars=20, totalStars=160 (第1名 晋级区)
  // - #OWN (梦回大唐): 1 胜 1 负，场1赢(75★ vs 68★)、场2输(72★ vs 75★) -> attackStars=147, winBonusStars=10, totalStars=157 (第2名 保级区，靠+10胜场奖星排名仍低于#C1!)
  // - 其余 6 个部落按名次排列，第 7、8 名落入 Master League I 降级区
  const clans = [
    { tag: '#C1', name: '一档霸主', clanLevel: 28, members: [] },
    {
      tag: '#OWN',
      name: '梦回大唐',
      clanLevel: 25,
      members: [
        { tag: '#M1', name: '满星大哥', townHallLevel: 19 },
        { tag: '#M2', name: '六星替补', townHallLevel: 18 },
        { tag: '#M3', name: '漏刀选手', townHallLevel: 18 },
        { tag: '#M4', name: '全程板凳', townHallLevel: 17 }
      ]
    },
    { tag: '#C3', name: '三号部落', clanLevel: 22, members: [] },
    { tag: '#C4', name: '四号部落', clanLevel: 21, members: [] },
    { tag: '#C5', name: '五号部落', clanLevel: 20, members: [] },
    { tag: '#C6', name: '六号部落', clanLevel: 19, members: [] },
    { tag: '#C7', name: '七号保级难', clanLevel: 18, members: [] },
    { tag: '#C8', name: '八号垫底', clanLevel: 17, members: [] }
  ];

  const makeWar = (cTag, cName, cStars, cDest, oTag, oName, oStars, oDest, state = 'warEnded', cMembers = [], oMembers = []) => ({
    state,
    teamSize: 30,
    clan: { tag: cTag, name: cName, stars: cStars, destructionPercentage: cDest, members: cMembers },
    opponent: { tag: oTag, name: oName, stars: oStars, destructionPercentage: oDest, members: oMembers }
  });

  const rounds = [
    // R1: #OWN 胜 #C8, #C1 胜 #C7, #C3 胜 #C6, #C4 胜 #C5
    {
      warTags: [
        makeWar('#OWN', '梦回大唐', 75, 92.5, '#C8', '八号垫底', 50, 70.0, 'warEnded', [
          { tag: '#M1', name: '满星大哥', townHallLevel: 19, attacks: [{ stars: 3, destructionPercentage: 100 }] },
          { tag: '#M2', name: '六星替补', townHallLevel: 18, attacks: [{ stars: 3, destructionPercentage: 100 }] },
          { tag: '#M3', name: '漏刀选手', townHallLevel: 18, attacks: [] }
        ]),
        makeWar('#C1', '一档霸主', 70, 90.0, '#C7', '七号保级难', 55, 72.0),
        makeWar('#C3', '三号部落', 68, 86.0, '#C6', '六号部落', 60, 80.0),
        makeWar('#C4', '四号部落', 66, 85.0, '#C5', '五号部落', 62, 81.0)
      ]
    },
    // R2: #C1 胜 #OWN (自家在 opponent 侧), #C3 胜 #C7, #C4 胜 #C8, #C5 胜 #C6
    {
      warTags: [
        makeWar('#C1', '一档霸主', 75, 94.2, '#OWN', '梦回大唐', 72, 91.1, 'warEnded', [], [
          { tag: '#M1', name: '满星大哥', townHallLevel: 19, attacks: [{ stars: 3, destructionPercentage: 100 }] },
          { tag: '#M2', name: '六星替补', townHallLevel: 18, attacks: [{ stars: 3, destructionPercentage: 100 }] }
        ]),
        makeWar('#C3', '三号部落', 67, 85.5, '#C7', '七号保级难', 52, 71.0),
        makeWar('#C4', '四号部落', 65, 84.0, '#C8', '八号垫底', 48, 66.0),
        makeWar('#C5', '五号部落', 64, 83.0, '#C6', '六号部落', 58, 78.0)
      ]
    },
    // R3: #OWN 胜 #C3 (让 #M1 拿到第 9 星验证满 8★ = 100% 上限)
    {
      warTags: [
        makeWar('#OWN', '梦回大唐', 76, 93.4, '#C3', '三号部落', 60, 80.0, 'warEnded', [
          { tag: '#M1', name: '满星大哥', townHallLevel: 19, attacks: [{ stars: 3, destructionPercentage: 100 }] }
        ]),
        makeWar('#C1', '一档霸主', 78, 96.0, '#C4', '四号部落', 60, 80.0),
        makeWar('#C5', '五号部落', 61, 80.0, '#C7', '七号保级难', 50, 70.0),
        makeWar('#C6', '六号部落', 59, 79.0, '#C8', '八号垫底', 45, 65.0)
      ]
    },
    // R4: 进行中（inWar，未出刀标记为 待出，不计入 +10 胜利奖星）
    {
      warTags: [
        makeWar('#OWN', '梦回大唐', 12, 20.0, '#C4', '四号部落', 10, 18.0, 'inWar', [
          { tag: '#M2', name: '六星替补', townHallLevel: 18, attacks: [] }
        ])
      ]
    },
    // R5~R7: 未开打（字符串 '#0'）
    { warTags: ['#0', '#0', '#0', '#0'] },
    { warTags: ['#0', '#0', '#0', '#0'] },
    { warTags: ['#0', '#0', '#0', '#0'] }
  ];

  const analyzed = analyzeCwlGroupArchive(
    { state: 'inWar', season: '2026-12-01', clans, rounds },
    '#OWN',
    { warLeague: { name: 'Master League I' } }
  );

  assert.equal(analyzed.standings.length, 8);
  // 含 R4 inWar(12★) 时：#OWN 235+20=255 排第1（晋级区），#C1 223+30=253 排第2（保级区）
  const c1Row = analyzed.standings.find((s) => s.tag === '#C1');
  assert.equal(c1Row.rank, 2);
  assert.equal(c1Row.attackStars, 223);
  assert.equal(c1Row.winBonusStars, 30);
  assert.equal(c1Row.totalStars, 253);
  assert.equal(c1Row.zone, 'stay');
  assert.equal(c1Row.zoneLabel, '保级区');

  const ownRow = analyzed.standings.find((s) => s.tag === '#OWN');
  assert.equal(ownRow.isOwn, true);
  assert.equal(ownRow.wins, 2);
  assert.equal(ownRow.losses, 1);
  assert.equal(ownRow.attackStars, 235);
  assert.equal(ownRow.winBonusStars, 20);
  assert.equal(ownRow.totalStars, 255);
  assert.equal(ownRow.totalDestruction, 297); // 92.5+91.1+93.4+20.0
  assert.equal(ownRow.rank, 1);
  assert.equal(ownRow.zone, 'promote');
  assert.equal(ownRow.zoneLabel, '晋级区');

  // 仅前 3 轮已结束场次对比：#OWN 进攻星 223 == #C1 进攻星 223，但 #C1 3胜(+30) 胜过 #OWN 2胜(+20) 稳居第1！
  const endedOnly = analyzeCwlGroupArchive(
    { state: 'ended', season: '2026-12-01', clans, rounds: rounds.slice(0, 3) },
    '#OWN',
    { warLeague: { name: 'Master League I' } }
  );
  assert.equal(endedOnly.standings[0].tag, '#C1');
  assert.equal(endedOnly.standings[0].totalStars, 253);
  assert.equal(endedOnly.standings[1].tag, '#OWN');
  assert.equal(endedOnly.standings[1].totalStars, 243);

  // 第 7、8 名落入 Master I 降级区（1晋2降）
  assert.equal(analyzed.standings[6].zone, 'demote');
  assert.equal(analyzed.standings[7].zone, 'demote');
  assert.equal(analyzed.standings[1].zone, 'stay');

  // Master League I 第 1 名：基础奖章 380，基础额外名额 3 + 2 胜 = 5 个额外名额
  assert.equal(analyzed.medalEstimate.baseMedals8Stars, 380);
  assert.equal(analyzed.medalEstimate.guaranteedBonusSlots, 3);
  assert.equal(analyzed.medalEstimate.winBonusSlots, 2);
  assert.equal(analyzed.medalEstimate.totalBonusSlots, 5);

  // 7 轮对阵
  assert.equal(analyzed.roundMatches.length, 7);
  assert.equal(analyzed.roundMatches[0].result, 'win');
  assert.equal(analyzed.roundMatches[1].result, 'loss');
  assert.equal(analyzed.roundMatches[3].result, 'inWar');
  assert.equal(analyzed.roundMatches[4].result, 'upcoming');

  // R1~R7 换人矩阵与 8★=100% 奖章进度
  const m1 = analyzed.substitutions.find((m) => m.tag === '#M1');
  const m2 = analyzed.substitutions.find((m) => m.tag === '#M2');
  const m3 = analyzed.substitutions.find((m) => m.tag === '#M3');
  const m4 = analyzed.substitutions.find((m) => m.tag === '#M4');

  assert.equal(m1.totalStars, 9);
  assert.equal(m1.medalPercent, 100); // 上限 100%
  assert.equal(m1.reached8Stars, true);
  assert.equal(m1.cells.length, 7);
  assert.equal(m1.cells[0].label, '3★');
  assert.equal(m1.cells[3].status, 'bench');

  assert.equal(m2.totalStars, 6);
  assert.equal(m2.medalPercent, 80); // 20 + 6*10
  assert.equal(m2.reached8Stars, false);
  assert.equal(m2.cells[3].status, 'pending');
  assert.equal(m2.cells[3].label, '待出');

  assert.equal(m3.missedAttacks, 1);
  assert.equal(m3.medalPercent, 20);
  assert.equal(m3.cells[0].status, 'missed');
  assert.equal(m3.cells[0].label, '漏刀');

  assert.equal(m4.roundsPlayed, 0);
  assert.equal(m4.benchRounds, 4);
  assert.equal(m4.medalPercent, 20);
  assert.equal(m4.cells.slice(0, 4).every((c) => c.status === 'bench' && c.label === '休'), true);
  assert.equal(
    m4.cells.slice(4, 7).every((c) => c.status === 'unscheduled' && c.stars === null && c.destruction === 0 && c.label === '待定'),
    true
  );

  // Champion League I 规则校验：0 晋 3 降，基础额外名额 4
  const champ = analyzeCwlGroupArchive(
    { state: 'ended', season: '2026-12-01', clans, rounds: rounds.slice(0, 3) },
    '#OWN',
    { warLeague: { name: 'Champion League I' } }
  );
  assert.equal(champ.standings[0].zone, 'stay'); // Champion I 无晋级区
  assert.equal(champ.standings[5].zone, 'demote');
  assert.equal(champ.standings[6].zone, 'demote');
  assert.equal(champ.standings[7].zone, 'demote');
  assert.equal(champ.medalEstimate.guaranteedBonusSlots, 4);
});

test('analyzePlayerLegend: handles negative/positive defense trophies, chartPoints, armyLinks dedup & zero-day fallback', () => {
  const legend = analyzePlayerLegend({
    playerTag: 'qucrrqjpj',
    seasonData: {
      seasonStart: '2026-12-21T05:00:00.000Z',
      seasonEnd: '2027-01-18T05:00:00.000Z',
      armyShareCodes: ['code1', 'code2', 'code1', 'code3', 'code4', 'code5'],
      stats: {
        attacks: 16,
        defenses: 20,
        attackTriples: 15,
        defenseTriples: 11,
        averageOffense: 39.375,
        averageDefense: -33.55
      }
    },
    seriesData: {
      tag: '#QUCRRQJPJ',
      items: [
        // 非活跃日应被过滤
        { day: '2026-12-19', attacks: 0, defenses: 0, attackTrophies: 0, defenseTrophies: 0 },
        // 常规负数防守杯
        { day: '2026-12-21', attacks: 8, defenses: 8, attackTrophies: 253, defenseTrophies: -218, closingTrophies: 5410, globalRank: 12 },
        // 模拟接口偶发正数防守杯（仍按扣杯处理防歧义）
        { day: '2026-12-22', attacks: 8, defenses: 8, attackTrophies: 280, defenseTrophies: 240, closingTrophies: 5450, globalRank: 3 }
      ]
    },
    historyData: {
      items: [
        {
          season: 'v2-2026-11-23T05:00:00Z',
          seasonEnd: '2026-11-23T05:00:00.000Z',
          league: { name: 'Legend League I' },
          trophies: 6044,
          attackWins: 224,
          expLevel: 234,
          name: 'Mouth Breather'
        }
      ]
    }
  });

  assert.equal(legend.playerTag, '#QUCRRQJPJ');
  assert.equal(legend.playerName, 'Mouth Breather');
  assert.equal(legend.hasLegendData, true);
  assert.equal(legend.activeDaysCount, 2);

  // dailyRows 日期倒序
  assert.equal(legend.dailyRows[0].day, '2026-12-22');
  assert.equal(legend.dailyRows[0].defenseTrophies, -240);
  assert.equal(legend.dailyRows[0].netTrophies, 40);
  assert.equal(legend.dailyRows[1].day, '2026-12-21');
  assert.equal(legend.dailyRows[1].defenseTrophies, -218);
  assert.equal(legend.dailyRows[1].netTrophies, 35);

  // chartPoints 日期正序
  assert.equal(legend.chartPoints[0].shortDay, '12-21');
  assert.equal(legend.chartPoints[0].defenseLossAbs, 218);
  assert.equal(legend.chartPoints[1].shortDay, '12-22');
  assert.equal(legend.chartPoints[1].netTrophies, 40);

  // stats 汇总
  assert.equal(legend.stats.attacks, 16);
  assert.equal(legend.stats.tripleRate, 93.8);
  assert.equal(legend.stats.averageOffense, 39.38);
  assert.equal(legend.stats.averageDefense, -33.55);
  assert.equal(legend.stats.netPerDayAvg, 37.5); // (40 + 35) / 2

  // armyLinks 去重最多 4 条
  assert.equal(legend.armyLinks.length, 4);
  assert.equal(legend.armyLinks[0].copyUrl, 'https://link.clashofclans.com/en?action=CopyArmy&army=code1');
  assert.equal(legend.armyLinks[3].shareCode, 'code4');

  // pastSeasons
  assert.equal(legend.pastSeasons.length, 1);
  assert.equal(legend.pastSeasons[0].season, '2026-11');
  assert.equal(legend.pastSeasons[0].trophies, 6044);

  // 0 活跃日与空数据安全降级
  const emptyLegend = analyzePlayerLegend({
    playerTag: '#NEWBIE',
    seasonData: null,
    seriesData: { tag: '#NEWBIE', items: [{ day: '2026-12-22', attacks: 0, defenses: 0, attackTrophies: 0, defenseTrophies: 0 }] },
    historyData: { items: [] }
  });
  assert.equal(emptyLegend.hasLegendData, false);
  assert.equal(emptyLegend.activeDaysCount, 0);
  assert.equal(emptyLegend.stats.tripleRate, 0);
  assert.equal(emptyLegend.stats.averageOffense, 0);
  assert.equal(emptyLegend.stats.averageDefense, 0);
  assert.equal(emptyLegend.stats.netPerDayAvg, 0);
  assert.deepEqual(emptyLegend.dailyRows, []);
  assert.deepEqual(emptyLegend.chartPoints, []);
  assert.deepEqual(emptyLegend.armyLinks, []);
  assert.deepEqual(emptyLegend.pastSeasons, []);
});

test('I2 regression: calculateCwlBonus uses ownClanTag from clans[1] via analyzeCwlGroupArchive and never falls back to clans[0]', () => {
  const seasons = [
    {
      season: '2026-12-01',
      state: 'ended',
      warSize: 15,
      warLeague: { name: 'Master League I' },
      rank: 2,
      stars: 210,
      destruction: 510.5,
      rounds: { won: 5, tied: 0, lost: 2 }
    }
  ];

  const archiveGroup = {
    season: '2026-12-01',
    state: 'ended',
    clans: [
      {
        tag: '#OTHER0',
        name: '他人部落',
        members: [{ tag: '#X1', name: '别人家大佬', townHallLevel: 19 }]
      },
      {
        tag: '#OWN88',
        name: '梦回大唐',
        members: [
          { tag: '#A1', name: '满勤主力', townHallLevel: 19 },
          { tag: '#A2', name: '漏刀高星', townHallLevel: 19 },
          { tag: '#A3', name: '满勤次席', townHallLevel: 18 }
        ]
      }
    ],
    rounds: [
      {
        warTags: [
          {
            state: 'warEnded',
            clan: {
              tag: '#OTHER0',
              name: '他人部落',
              stars: 45,
              destructionPercentage: 100,
              members: [
                { tag: '#X1', name: '别人家大佬', townHallLevel: 19, attacks: [{ stars: 3, destructionPercentage: 100 }] }
              ]
            },
            opponent: {
              tag: '#OWN88',
              name: '梦回大唐',
              stars: 42,
              destructionPercentage: 95,
              members: [
                { tag: '#A1', name: '满勤主力', townHallLevel: 19, attacks: [{ stars: 3, destructionPercentage: 100 }] },
                { tag: '#A2', name: '漏刀高星', townHallLevel: 19, attacks: [{ stars: 3, destructionPercentage: 100 }] },
                { tag: '#A3', name: '满勤次席', townHallLevel: 18, attacks: [{ stars: 2, destructionPercentage: 90 }] }
              ]
            }
          }
        ]
      },
      {
        warTags: [
          {
            state: 'warEnded',
            clan: {
              tag: '#OWN88',
              name: '梦回大唐',
              stars: 40,
              destructionPercentage: 92,
              members: [
                { tag: '#A1', name: '满勤主力', townHallLevel: 19, attacks: [{ stars: 3, destructionPercentage: 100 }] },
                { tag: '#A2', name: '漏刀高星', townHallLevel: 19, attacks: [] }, // 漏 1 刀
                { tag: '#A3', name: '满勤次席', townHallLevel: 18, attacks: [{ stars: 3, destructionPercentage: 100 }] }
              ]
            },
            opponent: { tag: '#OTHER0', name: '他人部落', stars: 39, destructionPercentage: 90, members: [] }
          }
        ]
      }
    ]
  };

  // 自家在 clans[1]，应基于自家 substitutions 排序（满勤优先，绝不混入 #OTHER0）
  const ownBonus = calculateCwlBonus(seasons, archiveGroup, 6, '#OWN88');
  assert.equal(ownBonus.hasLiveGroup, true);
  assert.equal(ownBonus.recommendedList.length, 3);
  assert.equal(ownBonus.recommendedList.some((m) => m.tag === '#X1'), false);
  assert.deepEqual(
    ownBonus.recommendedList.map((m) => m.tag),
    ['#A1', '#A3', '#A2']
  );
  assert.equal(ownBonus.recommendedList[0].stars, 6);
  assert.equal(ownBonus.recommendedList[0].missedAttacks, 0);
  assert.equal(ownBonus.recommendedList[2].missedAttacks, 1);

  // 未传 ownClanTag 或匹配不到自家部落时，必须返回空数组，绝不越权回退 clans[0]
  const missingTag = calculateCwlBonus(seasons, archiveGroup, 6);
  assert.deepEqual(missingTag.recommendedList, []);

  const unmatchedTag = calculateCwlBonus(seasons, archiveGroup, 6, '#NOTEXIST');
  assert.deepEqual(unmatchedTag.recommendedList, []);

  const clansOnlyUnmatched = calculateCwlBonus(seasons, { clans: archiveGroup.clans }, 6, '#NOTEXIST');
  assert.deepEqual(clansOnlyUnmatched.recommendedList, []);
});

test('I6 regression: inWar does not prematurely count missed attacks in aggregateClanWars & calculateCwlBonus', () => {
  const inWarData = [
    {
      state: 'inWar',
      teamSize: 15,
      attacksPerMember: 2,
      endTime: '20261224T100000.000Z',
      clan: {
        tag: '#OWN88',
        name: '梦回大唐',
        stars: 18,
        destructionPercentage: 45,
        attacks: 6,
        members: [
          {
            tag: '#P1',
            name: '先出一刀三星',
            townhallLevel: 19,
            attacks: [{ stars: 3, destructionPercentage: 100 }]
          },
          {
            tag: '#P2',
            name: '尚未出刀',
            townhallLevel: 18,
            attacks: []
          }
        ]
      },
      opponent: { tag: '#OPP', name: '对手', stars: 15, destructionPercentage: 40, attacks: 5, members: [] }
    }
  ];

  const agg = aggregateClanWars(inWarData, '#OWN88');
  const p1 = agg.members.find((m) => m.tag === '#P1');
  const p2 = agg.members.find((m) => m.tag === '#P2');

  assert.equal(p1.actualAttacks, 1);
  assert.equal(p1.expectedAttacks, 1);
  assert.equal(p1.pendingAttacks, 1);
  assert.equal(p1.missedAttacks, 0);
  assert.equal(p1.trueAvgStars, 3);

  assert.equal(p2.actualAttacks, 0);
  assert.equal(p2.expectedAttacks, 0);
  assert.equal(p2.pendingAttacks, 2);
  assert.equal(p2.missedAttacks, 0);
  assert.equal(p2.trueAvgStars, 0);

  // calculateCwlBonus groupData.wars 分支：inWar 未出刀不记漏刀
  const liveInWarGroup = {
    season: '2026-12',
    clanTag: '#OWN88',
    wars: [
      {
        state: 'inWar',
        attacksPerMember: 1,
        clan: {
          tag: '#OWN88',
          members: [
            { tag: '#A', name: '已出刀', townhallLevel: 19, attacks: [{ stars: 3, destructionPercentage: 100 }] },
            { tag: '#B', name: '进行中未出刀', townhallLevel: 19, attacks: [] }
          ]
        },
        opponent: { tag: '#E1', members: [] }
      }
    ]
  };
  const bonus = calculateCwlBonus([], liveInWarGroup, 6, '#OWN88');
  const bMember = bonus.recommendedList.find((m) => m.tag === '#B');
  assert.equal(bMember.missedAttacks, 0);
});

test('I7 regression: missing live roster sets tri-state inClan=null and exports 未核实 in XLSX sheets', () => {
  const wars = [
    {
      state: 'warEnded',
      teamSize: 15,
      attacksPerMember: 2,
      endTime: '20261221T100000.000Z',
      clan: {
        tag: '#OWN88',
        name: '梦回大唐',
        stars: 44,
        destructionPercentage: 97.5,
        attacks: 30,
        members: [
          {
            tag: '#P1',
            name: '未知在部状态成员',
            townhallLevel: 19,
            attacks: [
              { stars: 3, destructionPercentage: 100 },
              { stars: 3, destructionPercentage: 100 }
            ]
          }
        ]
      },
      opponent: { tag: '#E1', name: '对手', stars: 40, destructionPercentage: 90, attacks: 30, members: [] }
    }
  ];

  const aggNoRoster = aggregateClanWars(wars, '#OWN88');
  assert.equal(aggNoRoster.members[0].inClan, null);

  const fallbackReport = buildClanWarReport({ wars, ownClanTag: '#OWN88' });
  assert.equal(fallbackReport.hasLiveRoster, false);
  assert.equal(fallbackReport.regular.members[0].inClan, null);
  assert.equal(fallbackReport.combined[0].inClan, null);
  assert.equal(fallbackReport.currentRoster[0].inClan, null);

  const bytes = buildWarReportXlsxBytes(fallbackReport);
  const zipFiles = parseStoredZip(bytes);
  const sheet4 = zipFiles.get('xl/worksheets/sheet4.xml'); // 当前成员
  const sheet7 = zipFiles.get('xl/worksheets/sheet7.xml'); // 综合对比
  const sheet8 = zipFiles.get('xl/worksheets/sheet8.xml'); // 普通战上场人员

  assert.ok(sheet4.includes('未核实（回退最近战表）'));
  assert.ok(sheet7.includes('>未核实<'));
  assert.ok(sheet8.includes('>未核实<'));
  assert.equal(sheet7.includes('>在部<'), false);
  assert.equal(sheet8.includes('>在部<'), false);
});

test('M4 regression: CWL archive with only R1 scheduled marks R2~R7 as unscheduled 待定 without counting benchRounds', () => {
  const archive = {
    season: '2026-12-01',
    state: 'inWar',
    clans: [
      {
        tag: '#OWN',
        name: '梦回大唐',
        members: [
          { tag: '#M1', name: '首轮首发', townHallLevel: 19 },
          { tag: '#M2', name: '首轮轮休', townHallLevel: 18 }
        ]
      },
      { tag: '#OPP1', name: '一号对手', members: [] }
    ],
    rounds: [
      {
        warTags: [
          {
            state: 'warEnded',
            clan: {
              tag: '#OWN',
              name: '梦回大唐',
              stars: 42,
              destructionPercentage: 95,
              members: [
                { tag: '#M1', name: '首轮首发', townHallLevel: 19, attacks: [{ stars: 3, destructionPercentage: 100 }] }
              ]
            },
            opponent: { tag: '#OPP1', name: '一号对手', stars: 38, destructionPercentage: 88, members: [] }
          }
        ]
      }
    ]
  };

  const analyzed = analyzeCwlGroupArchive(archive, '#OWN', { warLeague: { name: 'Master League I' } });
  const m1 = analyzed.substitutions.find((m) => m.tag === '#M1');
  const m2 = analyzed.substitutions.find((m) => m.tag === '#M2');

  assert.equal(m1.roundsPlayed, 1);
  assert.equal(m1.benchRounds, 0);
  assert.equal(m1.cells[0].status, 'played');
  assert.equal(m1.cells[0].label, '3★');
  for (let i = 1; i < 7; i += 1) {
    assert.deepEqual(m1.cells[i], {
      round: i + 1,
      status: 'unscheduled',
      stars: null,
      destruction: 0,
      label: '待定'
    });
  }

  assert.equal(m2.roundsPlayed, 0);
  assert.equal(m2.benchRounds, 1);
  assert.equal(m2.cells[0].status, 'bench');
  assert.equal(m2.cells[0].label, '休');
  for (let i = 1; i < 7; i += 1) {
    assert.equal(m2.cells[i].status, 'unscheduled');
    assert.equal(m2.cells[i].label, '待定');
    assert.equal(m2.cells[i].destruction, 0);
  }
});

test('analyzeSpyRisk: recognizes 13-clan ally as LOW/友盟自己人 (score=0), while blacklist & enemy hits still override to HIGH', () => {
  const now = new Date('2026-12-24T08:00:00.000Z');
  const allianceDirectory = {
    '#QCLJJRU08': {
      name: '小白龙',
      clanTag: '#2RUUUJ8JJ',
      clanName: '梦回大唐',
      th: 19,
      roleLabel: '副首领',
      donations: 4200
    },
    '#ALLYBAD': {
      name: '内鬼甲',
      clanTag: '#2RYPGJ90Y',
      clanName: '龙炎',
      th: 18,
      roleLabel: '成员',
      donations: 300
    }
  };

  // 1. 友盟自己人（即使近 30 天频繁在兄弟盟之间跳槽 >=4 次，也直接判 LOW / 友盟自己人 / score=0 且理由置顶）
  const allySafe = analyzeSpyRisk({
    playerTag: 'qcljjru08',
    enemyClanTag: '#ENEMY99',
    ownClanTag: '#20JU2U998',
    allianceDirectory,
    playerHistory: [
      { name: '小白龙', tag: '#QCLJJRU08', th: 19, time: '2026-12-23T10:00:00Z', clan: '#2RUUUJ8JJ', type: 'join' },
      { name: '小白龙', tag: '#QCLJJRU08', th: 19, time: '2026-12-18T10:00:00Z', clan: '#2RYPGJ90Y', type: 'join' },
      { name: '小白龙', tag: '#QCLJJRU08', th: 19, time: '2026-12-12T10:00:00Z', clan: '#2J9JYQG8L', type: 'join' },
      { name: '小白龙', tag: '#QCLJJRU08', th: 19, time: '2026-12-05T10:00:00Z', clan: '#20JU2U998', type: 'join' }
    ],
    now
  });
  assert.equal(allySafe.riskLevel, 'LOW');
  assert.equal(allySafe.riskLabel, '友盟自己人');
  assert.equal(allySafe.score, 0);
  assert.deepEqual(allySafe.allyHit, {
    clanTag: '#2RUUUJ8JJ',
    clanName: '梦回大唐',
    name: '小白龙',
    roleLabel: '副首领',
    th: 19
  });
  assert.equal(
    allySafe.reasons[0],
    '已确认属于友盟兄弟部落「梦回大唐」（副首领），非敌方间谍'
  );

  // 2. 反例：命中本地黑名单时绝不因在友盟就放过，必须仍判 HIGH
  const allyBlacklisted = analyzeSpyRisk({
    playerTag: '#ALLYBAD',
    enemyClanTag: '#ENEMY99',
    allianceDirectory,
    blacklist: [{ id: 'bl-1', tag: '#ALLYBAD', name: '内鬼甲', category: '间谍嫌疑', reason: '曾泄露阵型' }],
    playerHistory: [],
    now
  });
  assert.equal(allyBlacklisted.riskLevel, 'HIGH');
  assert.equal(allyBlacklisted.riskLabel, '高风险 · 疑似间谍');
  assert.ok(allyBlacklisted.score >= 75);
  assert.equal(allyBlacklisted.allyHit?.clanName, '龙炎');
  assert.ok(allyBlacklisted.reasons.some((r) => r.includes('黑名单')));

  // 3. 反例：既在友盟又命中敌方历史轨迹，仍判 HIGH
  const allyEnemyHistory = analyzeSpyRisk({
    playerTag: '#ALLYBAD',
    enemyClanTag: '#ENEMY99',
    allianceDirectory,
    playerHistory: [
      { name: '内鬼甲', tag: '#ALLYBAD', th: 18, time: '2026-12-22T06:00:00Z', clan: '#ENEMY99', type: 'leave' }
    ],
    now
  });
  assert.equal(allyEnemyHistory.riskLevel, 'HIGH');
  assert.ok(allyEnemyHistory.score >= 80);
  assert.equal(allyEnemyHistory.allyHit?.clanName, '龙炎');
  assert.ok(allyEnemyHistory.reasons.some((r) => r.includes('疑似战前退部潜伏')));

  // 4. 非友盟成员返回 allyHit: null
  const stranger = analyzeSpyRisk({
    playerTag: '#STRANGER',
    allianceDirectory,
    playerHistory: [],
    now
  });
  assert.equal(stranger.allyHit, null);
  assert.equal(stranger.riskLevel, 'LOW');
  assert.equal(stranger.riskLabel, '低风险 · 轨迹正常');
});

test('buildAllianceOverview & formatAllianceRecruitText: aggregates 13 clans, sorts by donations, handles unsynced & formats group post', () => {
  const clansList = [
    { name: '梦回大唐', tag: '#2RUUUJ8JJ' },
    { name: 'AWPT WARRlOR', tag: '#2VGYV22V' },
    { name: '烟雨江南', tag: '#2C8VY8Y8P' },
    { name: '故障分盟', tag: '#ERRCLAN' }
  ];

  const liveData = {
    configured: true,
    updatedAt: '2026-12-24T01:47:32.602Z',
    clans: {
      '#2RUUUJ8JJ': {
        tag: '#2RUUUJ8JJ',
        name: '梦回大唐',
        memberCount: 50,
        totalDonations: 138848,
        totalReceived: 120203,
        warWinStreak: 1,
        currentWar: { state: 'private' },
        raidWeekend: { estimatedMedals: 1466, unfinishedCount: 0 },
        inactiveRadar: { suspectCount: 2 }
      },
      '#2VGYV22V': {
        tag: '#2VGYV22V',
        name: 'AWPT WARRIOR',
        memberCount: 50,
        totalDonations: 273404,
        totalReceived: 210000,
        warWinStreak: 4,
        currentWar: { state: 'inWar', teamSize: 30, clan: { stars: 82 }, opponent: { stars: 79 } },
        raidWeekend: { estimatedMedals: 1611, unfinishedCount: 1 },
        inactiveRadar: { suspectCount: 0 }
      },
      '#2C8VY8Y8P': {
        tag: '#2C8VY8Y8P',
        name: '烟雨江南',
        memberCount: 47,
        totalDonations: 31075,
        totalReceived: 29000,
        warWinStreak: 15,
        currentWar: { state: 'preparation', teamSize: 25 },
        raidWeekend: { estimatedMedals: 990, unfinishedCount: 3 },
        inactiveRadar: { suspectCount: 1 }
      },
      '#ERRCLAN': {
        tag: '#ERRCLAN',
        name: '故障分盟',
        memberCount: 0,
        totalDonations: 0,
        totalReceived: 0,
        error: 'HTTP 503'
      }
    }
  };

  const overview = buildAllianceOverview(liveData, clansList);
  assert.equal(overview.configured, true);
  assert.equal(overview.updatedAt, '2026-12-24T01:47:32.602Z');
  assert.equal(overview.totalMembers, 147);
  assert.equal(overview.totalVacancies, 3); // 故障分盟不虚增空位
  assert.equal(overview.totalDonations, 273404 + 138848 + 31075);
  assert.equal(overview.rows.length, 4);

  // 按总捐兵降序排列
  assert.deepEqual(
    overview.rows.map((r) => r.name),
    ['AWPT WARRIOR', '梦回大唐', '烟雨江南', '故障分盟']
  );
  assert.equal(overview.rows[0].warState, 'inWar');
  assert.equal(overview.rows[0].warStatusLabel, '战斗日');
  assert.equal(overview.rows[0].warScoreText, '82★:79★');
  assert.equal(overview.rows[0].raidMedals, 1611);
  assert.equal(overview.rows[0].raidUnfinished, 1);

  assert.equal(overview.rows[1].warState, 'private');
  assert.equal(overview.rows[1].suspectCount, 2);

  assert.equal(overview.rows[2].vacancies, 3);
  assert.equal(overview.rows[2].warState, 'preparation');
  assert.equal(overview.rows[2].warScoreText, '25v25');
  assert.equal(overview.rows[2].warWinStreak, 15);

  assert.equal(overview.rows[0].isSynced, true);
  assert.equal(overview.rows[0].synced, true);
  assert.equal(overview.rows[3].isSynced, false);
  assert.equal(overview.rows[3].synced, false);
  assert.equal(overview.rows[3].vacancies, 0);
  assert.equal(overview.rows[3].warStatusLabel, '未同步');

  // 招人空位榜文案：优先列出有空位的兄弟部落（如 缺3人），再列满员部落，未同步/超时部落单列【暂未同步】绝不误标「满员 0/50」
  const recruitText = formatAllianceRecruitText(overview);
  assert.match(recruitText, /烟雨江南.*缺3人.*15连胜/);
  assert.match(recruitText, /AWPT WARRIOR.*273,404/);
  assert.match(recruitText, /梦回大唐.*138,848/);
  assert.match(recruitText, /暂未同步/);
  assert.match(recruitText, /故障分盟（#ERRCLAN）：暂无实时人数/);
  assert.doesNotMatch(recruitText, /满员\s*0\/50/);
  assert.ok(recruitText.indexOf('烟雨江南') < recruitText.indexOf('AWPT WARRIOR'));
  assert.ok(recruitText.indexOf('AWPT WARRIOR') < recruitText.indexOf('暂未同步'));

  // 专项回归：超时/空成员列表/缺失节点均判 isSynced=false 且绝不计入满员主力或输出「满员 0/50」
  const timeoutOverview = buildAllianceOverview(
    {
      configured: true,
      updatedAt: '2026-12-24T02:00:00.000Z',
      clans: {
        '#2RUUUJ8JJ': {
          tag: '#2RUUUJ8JJ',
          name: '梦回大唐',
          memberCount: 50,
          totalDonations: 100000
        },
        '#TIMEOUT1': {
          tag: '#TIMEOUT1',
          name: '超时分盟',
          clanLevel: 20,
          memberCount: 0,
          members: [],
          totalDonations: 500
        },
        '#ERRCLAN': {
          tag: '#ERRCLAN',
          name: '故障分盟',
          error: 'ETIMEDOUT',
          memberCount: 0
        }
      }
    },
    [
      { name: '梦回大唐', tag: '#2RUUUJ8JJ' },
      { name: '超时分盟', tag: '#TIMEOUT1' },
      { name: '故障分盟', tag: '#ERRCLAN' },
      { name: '缺失分盟', tag: '#MISSING1' }
    ]
  );
  assert.equal(timeoutOverview.totalMembers, 50);
  assert.equal(timeoutOverview.totalVacancies, 0);
  const timeoutRow = timeoutOverview.rows.find((r) => r.tag === '#TIMEOUT1');
  const errRow = timeoutOverview.rows.find((r) => r.tag === '#ERRCLAN');
  const missingRow = timeoutOverview.rows.find((r) => r.tag === '#MISSING1');
  assert.equal(timeoutRow.isSynced, false);
  assert.equal(timeoutRow.synced, false);
  assert.equal(timeoutRow.vacancies, 0);
  assert.equal(errRow.isSynced, false);
  assert.equal(missingRow.isSynced, false);

  const timeoutRecruitText = formatAllianceRecruitText(timeoutOverview);
  assert.match(timeoutRecruitText, /满员主力部落（共 1 个）/);
  assert.match(timeoutRecruitText, /暂未同步.*共 3 个/);
  assert.match(timeoutRecruitText, /超时分盟（#TIMEOUT1）：暂无实时人数/);
  assert.match(timeoutRecruitText, /故障分盟（#ERRCLAN）：暂无实时人数/);
  assert.match(timeoutRecruitText, /缺失分盟（#MISSING1）：暂无实时人数/);
  assert.doesNotMatch(timeoutRecruitText, /满员\s*0\/50/);

  // 未同步态：保留原清单顺序，空位和人数均为 0
  const unsynced = buildAllianceOverview({ configured: false, updatedAt: '', clans: {} }, clansList);
  assert.equal(unsynced.configured, false);
  assert.equal(unsynced.totalMembers, 0);
  assert.equal(unsynced.totalVacancies, 0);
  assert.deepEqual(
    unsynced.rows.map((r) => r.tag),
    ['#2RUUUJ8JJ', '#2VGYV22V', '#2C8VY8Y8P', '#ERRCLAN']
  );
  assert.match(formatAllianceRecruitText(unsynced), /暂未同步/);
});

test('formatInactiveRadarText: renders compareDays, suspect & watch lists and degrades safely on empty', () => {
  const radar = {
    compareDays: 7,
    compareDate: '2026-12-17',
    suspectCount: 1,
    watchCount: 1,
    rows: [
      {
        tag: '#DEAD1',
        name: '沉睡鱼',
        roleLabel: '成员',
        townHallLevel: 18,
        status: 'suspect',
        statusLabel: '疑似死鱼',
        reason: '近7天零捐零收零突袭且杯数未动'
      },
      {
        tag: '#WATCH1',
        name: '潜水员',
        roleLabel: '长老',
        townHallLevel: 19,
        status: 'watch',
        statusLabel: '待观察',
        reason: '本季零捐零收且未打都城'
      },
      {
        tag: '#ACT1',
        name: '活跃大佬',
        roleLabel: '副首领',
        townHallLevel: 19,
        status: 'active',
        statusLabel: '活跃',
        reason: ''
      }
    ]
  };

  const text = formatInactiveRadarText('梦回大唐', radar);
  assert.match(text, /梦回大唐/);
  assert.match(text, /近 7 天/);
  assert.match(text, /疑似死鱼 1 人/);
  assert.match(text, /待观察 1 人/);
  assert.match(text, /沉睡鱼.*近7天零捐零收零突袭且杯数未动/);
  assert.match(text, /潜水员.*本季零捐零收且未打都城/);
  assert.doesNotMatch(text, /活跃大佬/);

  const allActiveText = formatInactiveRadarText('龙炎', {
    compareDays: 0,
    compareDate: '2026-12-24',
    suspectCount: 0,
    watchCount: 0,
    rows: []
  });
  assert.match(allActiveText, /首日基线/);
  assert.match(allActiveText, /全员活跃/);

  const nullText = formatInactiveRadarText('', null);
  assert.match(nullText, /暂无活跃度对比数据/);
});

test('parseOfficialPlayerToVillage: maps English epic equipment & 6 heroes, splits readyEpics (>=18) vs missingItems (<18/unowned), and preserves existing JSON building state', () => {
  const existingProfile = { ...parseVillageExportJson(SAMPLE_EXPORT_JSON), tag: '#QCLJJRU08' };
  assert.ok(existingProfile.missingDefenses.includes('firecracker_tower'));
  assert.ok(existingProfile.activeUpgrades.length >= 5);
  assert.ok(existingProfile.underleveledDefenses.length >= 1);

  const apiPlayer = {
    tag: 'qcljjru08',
    name: '小白龙',
    clanTag: '#2RUUUJ8JJ',
    clanName: '梦回大唐',
    th: 19,
    expLevel: 268,
    trophies: 5420,
    bestTrophies: 5890,
    warStars: 2410,
    heroes: [
      { name: 'Barbarian King', level: 100, maxLevel: 100 },
      { name: 'Archer Queen', level: 101, maxLevel: 101 },
      { name: 'Grand Warden', level: 85, maxLevel: 85 },
      { name: 'Royal Champion', level: 50, maxLevel: 50 },
      { name: 'Minion Prince', level: 80, maxLevel: 80 },
      { name: 'Dragon Duke', level: 25, maxLevel: 25 },
      { name: 'Battle Machine', level: 35, maxLevel: 35 } // 夜世界英雄应自动忽略
    ],
    equipment: [
      { name: 'Electro Boots', level: 27, maxLevel: 27 },
      { name: 'Spiky Ball', level: 27, maxLevel: 27 },
      { name: 'Action Figure', level: 27, maxLevel: 27 },
      { name: 'Rocket Backpack', level: 18, maxLevel: 27 }, // 恰好 18 级成型门槛
      { name: 'Revenge Deck', level: 21, maxLevel: 27 },
      { name: 'Fireball', level: 17, maxLevel: 27 }, // 17 级低于成型门槛 -> missingItems
      { name: 'Magic Mirror', level: 1, maxLevel: 27 }, // 1 级低于成型门槛 -> missingItems
      { name: 'Blizzard Axe', level: 26, maxLevel: 33 }, // 神话装备应收入 unknownNewEquipments
      { name: 'Monolith Arrow', level: 8, maxLevel: 27 }, // 2026 新史诗应收入 unknownNewEquipments
      { name: 'Eternal Tome', level: 18, maxLevel: 18 } // 普通装备不影响史诗统计
    ],
    spells: { lightning: 14, earthquake: 8 }
  };

  const converted = parseOfficialPlayerToVillage(apiPlayer, existingProfile);
  assert.equal(converted.tag, '#QCLJJRU08');
  assert.equal(converted.name, '小白龙');
  assert.equal(converted.townHall, 19);
  assert.equal(converted.warStars, 2410);
  assert.equal(converted.bestTrophies, 5890);
  assert.equal(converted.source, 'official_api');
  assert.equal(converted.isAccountSwitch, false);
  assert.ok(converted.syncedAt);
  assert.ok(converted.unknownNewEquipments.some((e) => e.label.includes('暴雪战斧') && e.level === 26));
  assert.ok(converted.unknownNewEquipments.some((e) => e.label.includes('巨石箭') && e.level === 8));

  // 切换不同账号时不得串号保留旧账号的施工队列、缺防、法术等级与发育阶段
  const existingWithStage = {
    ...existingProfile,
    stage: 'late_th',
    suggestedStage: 'fresh_th',
    spellLevels: { lightning: 14, earthquake: 8 }
  };
  const switchedMissingSpells = parseOfficialPlayerToVillage(
    { tag: '#OTHER99', name: '其他成员', th: 17, heroes: [], equipment: [] },
    existingWithStage
  );
  assert.equal(switchedMissingSpells.isAccountSwitch, true);
  assert.deepEqual(switchedMissingSpells.activeUpgrades, []);
  assert.deepEqual(switchedMissingSpells.missingDefenses, []);
  assert.deepEqual(switchedMissingSpells.underleveledDefenses, []);
  assert.deepEqual(switchedMissingSpells.spellLevels, { lightning: null, earthquake: null });
  assert.equal(switchedMissingSpells.suggestedStage, 'mid_th');

  // 切换不同账号且新号 spells 显式为 0 或部分缺失时，缺失法术仍严格返回 null（绝不继承旧号）
  const switchedZeroSpells = parseOfficialPlayerToVillage(
    {
      tag: '#OTHER100',
      name: '零法术新号',
      th: 16,
      heroes: [],
      equipment: [],
      spells: { lightning: 0, earthquake: 0 }
    },
    existingWithStage
  );
  assert.equal(switchedZeroSpells.isAccountSwitch, true);
  assert.deepEqual(switchedZeroSpells.spellLevels, { lightning: null, earthquake: null });
  assert.equal(switchedZeroSpells.suggestedStage, 'mid_th');

  const switchedPartialSpells = parseOfficialPlayerToVillage(
    {
      tag: '#OTHER101',
      name: '单法术新号',
      th: 16,
      heroes: [],
      equipment: [],
      spells: { lightning: 10, earthquake: 0 }
    },
    existingWithStage
  );
  assert.equal(switchedPartialSpells.isAccountSwitch, true);
  assert.deepEqual(switchedPartialSpells.spellLevels, { lightning: 10, earthquake: null });

  // 旧画像缺少 tag（如手动去标签导入的示例 JSON）时也不得串号继承旧施工队列与缺防
  const taglessPrev = { ...existingWithStage, tag: '' };
  const fromTagless = parseOfficialPlayerToVillage(
    { tag: '#OTHER102', name: '从无标切换', th: 18, heroes: [], equipment: [] },
    taglessPrev
  );
  assert.equal(fromTagless.isAccountSwitch, true);
  assert.deepEqual(fromTagless.activeUpgrades, []);
  assert.deepEqual(fromTagless.missingDefenses, []);
  assert.deepEqual(fromTagless.spellLevels, { lightning: null, earthquake: null });

  // 主世界 6 位英雄完整映射且忽略夜世界战争机器
  assert.equal(converted.heroes.length, 6);
  assert.deepEqual(
    converted.heroes.map((h) => `${h.key}:${h.level}`),
    ['bk:100', 'aq:101', 'gw:85', 'rc:50', 'mp:80', 'dd:25']
  );

  // >=18 级进入 readyEpics
  const readyKeys = converted.readyEpics.map((e) => e.key);
  assert.deepEqual(
    readyKeys.sort(),
    ['action_figure', 'electro_boots', 'revenge_deck', 'rocket_backpack', 'spiky_ball']
  );
  assert.equal(converted.readyEpics.find((e) => e.key === 'electro_boots').level, 27);
  assert.equal(converted.readyEpics.find((e) => e.key === 'rocket_backpack').level, 18);

  // <18 级与未解锁均进入 missingItems 与 lowLevelEpics
  assert.ok(converted.missingItems.includes('fireball'));
  assert.ok(converted.missingItems.includes('magic_mirror'));
  assert.ok(converted.missingItems.includes('giant_gauntlet')); // 未解锁 -> level 0
  assert.ok(converted.missingItems.includes('stick_horse'));
  assert.ok(!converted.missingItems.includes('electro_boots'));
  assert.equal(converted.lowLevelEpics.find((e) => e.key === 'fireball').level, 17);
  assert.equal(converted.lowLevelEpics.find((e) => e.key === 'giant_gauntlet').level, 0);
  assert.equal(converted.readyEpics.length + converted.lowLevelEpics.length, 16);

  // 法术同步
  assert.deepEqual(converted.spellLevels, { lightning: 14, earthquake: 8 });

  // 合并保留旧 JSON 导入的建筑队列与防御短板（绝不清空）
  assert.deepEqual(converted.missingDefenses, existingProfile.missingDefenses);
  assert.equal(converted.activeUpgrades.length, existingProfile.activeUpgrades.length);
  assert.deepEqual(converted.underleveledDefenses, existingProfile.underleveledDefenses);

  // 无 existingProfile 且 spells 为数组形式也能正常转换
  const fresh = parseOfficialPlayerToVillage({
    tag: '#NEW1',
    name: '新同步玩家',
    th: 18,
    heroes: [{ name: 'Grand Warden', level: 70 }],
    equipment: [{ name: 'Fireball', level: 24 }],
    spells: [{ name: 'Lightning Spell', level: 12 }, { name: 'Earthquake Spell', level: 6 }]
  });
  assert.equal(fresh.townHall, 18);
  assert.ok(fresh.readyEpics.some((e) => e.key === 'fireball' && e.level === 24));
  assert.deepEqual(fresh.spellLevels, { lightning: 12, earthquake: 6 });
  assert.deepEqual(fresh.missingDefenses, []);
  assert.deepEqual(fresh.activeUpgrades, []);

  assert.throws(() => parseOfficialPlayerToVillage(null), /官方玩家档案/);
});

test('searchAllianceMembers: searches across 13 clans by name/tag/clan+name with O->0 tolerance, relevance+donations ranking & directory fallback', () => {
  const allianceLive = {
    configured: true,
    clans: {
      '#2RUUUJ8JJ': {
        tag: '#2RUUUJ8JJ',
        name: '梦回大唐',
        members: [
          {
            tag: '#QCLJJRU08',
            name: '小白龙',
            roleLabel: '副首领',
            townHallLevel: 19,
            donations: 4200,
            donationsReceived: 1800,
            trophies: 5400
          },
          {
            tag: '#GIVE11',
            name: 'give it up',
            roleLabel: '成员',
            townHallLevel: 19,
            donations: 1844,
            donationsReceived: 14104,
            trophies: 783
          }
        ]
      },
      '#2RYPGJ90Y': {
        tag: '#2RYPGJ90Y',
        name: '龙炎',
        members: [
          {
            tag: '#ALT002',
            name: '小白龙',
            roleLabel: '成员',
            townHallLevel: 18,
            donations: 6500,
            donationsReceived: 2000,
            trophies: 5100
          },
          {
            tag: '#ALT003',
            name: '小白龙小号',
            roleLabel: '成员',
            townHallLevel: 17,
            donations: 9000,
            donationsReceived: 500,
            trophies: 4800
          },
          {
            tag: '#ALT004',
            name: '无敌小白龙',
            roleLabel: '长老',
            townHallLevel: 19,
            donations: 9999,
            donationsReceived: 1000,
            trophies: 5500
          }
        ]
      }
    },
    memberDirectory: {
      '#QCLJJRU08': {
        name: '小白龙',
        clanTag: '#2RUUUJ8JJ',
        clanName: '梦回大唐',
        th: 19,
        roleLabel: '副首领',
        donations: 4200
      },
      '#DIRONLY9': {
        name: '仅目录小白龙',
        clanTag: '#2J9JYQG8L',
        clanName: '圣翼',
        th: 18,
        roleLabel: '成员',
        donations: 320
      }
    }
  };

  // 1. 跨多盟同名 + 多小号检索：精确昵称(按捐兵高优先) > 昵称前缀 > 昵称包含(含 memberDirectory 回退)
  const byName = searchAllianceMembers(allianceLive, ' 小白龙 ');
  assert.equal(byName.query, '小白龙');
  assert.equal(byName.total, 5);
  assert.deepEqual(
    byName.matches.map((m) => `${m.tag}:${m.matchType}`),
    [
      '#ALT002:exact_name', // 捐兵 6500 > 4200
      '#QCLJJRU08:exact_name',
      '#ALT003:name_prefix',
      '#ALT004:name_contains',
      '#DIRONLY9:name_contains' // memberDirectory 回退补全
    ]
  );
  assert.equal(byName.matches[1].clanName, '梦回大唐');
  assert.equal(byName.matches[1].received, 1800);
  assert.equal(byName.matches[1].trophies, 5400);
  assert.equal(byName.matches[4].clanName, '圣翼');

  // 2. 标签容错：无 #、小写、把数字 0 输成字母 O 均精确命中
  const byTagWithO = searchAllianceMembers(allianceLive, 'qcljjruo8');
  assert.equal(byTagWithO.total, 1);
  assert.equal(byTagWithO.matches[0].tag, '#QCLJJRU08');
  assert.equal(byTagWithO.matches[0].matchType, 'exact_tag');

  const byHashTag = searchAllianceMembers(allianceLive, '#QCLJJRU08');
  assert.equal(byHashTag.total, 1);
  assert.equal(byHashTag.matches[0].matchType, 'exact_tag');

  // 3. 大小写与忽略中间空格模糊匹配
  const fuzzySpace = searchAllianceMembers(allianceLive, 'GIVEITUP');
  assert.equal(fuzzySpace.total, 1);
  assert.equal(fuzzySpace.matches[0].tag, '#GIVE11');
  assert.equal(fuzzySpace.matches[0].matchType, 'exact_name');

  // 4. 部落名 + 昵称联合匹配
  const combo = searchAllianceMembers(allianceLive, '梦回 小白龙');
  assert.equal(combo.total, 1);
  assert.equal(combo.matches[0].tag, '#QCLJJRU08');
  assert.equal(combo.matches[0].matchType, 'clan_and_name');

  // 5. limit 截断与 total 保留全量计数
  const limited = searchAllianceMembers(allianceLive, '小白龙', { limit: 2 });
  assert.equal(limited.total, 5);
  assert.equal(limited.matches.length, 2);

  // 6. 空查询 / 空数据安全返回
  assert.deepEqual(searchAllianceMembers(allianceLive, '   '), { query: '', total: 0, matches: [] });
  assert.deepEqual(searchAllianceMembers(null, '小白龙'), { query: '小白龙', total: 0, matches: [] });
});
