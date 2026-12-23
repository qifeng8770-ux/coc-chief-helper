import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CLASHKING_API_BASE,
  BLACKLIST_CATEGORIES,
  normalizeTag,
  encodeTag,
  parseCoCTime,
  fetchCurrentWarBasic,
  fetchPreviousWars,
  fetchPlayerJoinLeave,
  fetchClanJoinLeave,
  fetchPlayerWarHits,
  fetchCwlSeasons,
  fetchCwlGroup,
  fetchClanDonationsSummary,
  clearIntelCache,
  analyzeSpyRisk,
  aggregateClanWars,
  formatWarReportText,
  analyzePlayerWarProfile,
  calculateCwlBonus,
  buildWarPlanFromWar,
  formatWarPlanText,
  parseDonationImportText,
  analyzeDonations,
  formatDonationReportText
} from '../web/js/core/clan-intel.js';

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
