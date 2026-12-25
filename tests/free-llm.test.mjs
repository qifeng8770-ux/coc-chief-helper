import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  VERTEX_BASE_URL,
  AI_STUDIO_BASE_URL,
  DEFAULT_GEMINI_MODELS,
  resolveGeminiEndpoints,
  resolveCandidateModels,
  stripJsonFence,
  parseJsonStrict,
  sanitizeErrorMessage,
  discoverGeminiFlashModels,
  callGeminiJson,
  createBudgetedLlmClient
} from '../scripts/lib/free-llm.mjs';
import {
  enrichNewsItemsWithAi,
  mergeNewsSourcesWithFallback,
  extractRecentSpecialEvents,
  ALLOWED_AI_IMPACT_TAGS
} from '../scripts/sync-official-news.mjs';
import {
  formatEventCountdown,
  getRecurringGameEvents,
  filterLiveSpecialEvents
} from '../web/js/core/game-events.js';
import { enrichArmiesWithAi, ALLOWED_ARMY_DIFFICULTIES } from '../scripts/enrich-live-armies-ai.mjs';
import {
  generateAllianceAiBrief,
  getBeijingDateStr,
  isRaidWeekendOngoing
} from '../scripts/generate-alliance-ai-brief.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function makeGeminiSuccessResponse(textContent) {
  const payload = {
    candidates: [
      {
        content: {
          parts: [{ text: typeof textContent === 'string' ? textContent : JSON.stringify(textContent) }]
        }
      }
    ]
  };
  return {
    ok: true,
    status: 200,
    async text() {
      return JSON.stringify(payload);
    },
    async json() {
      return payload;
    }
  };
}

function makeErrorResponse(status, message = 'error') {
  const body = JSON.stringify({ error: { code: status, message } });
  return {
    ok: false,
    status,
    async text() {
      return body;
    },
    async json() {
      return JSON.parse(body);
    }
  };
}

// ============================================================================
// 1. free-llm.mjs 核心客户端测试
// ============================================================================

test('free-llm: empty GEMINI_API_KEY returns configured=false without calling fetch', async () => {
  let called = 0;
  const mockFetch = async () => {
    called += 1;
    throw new Error('should not be called');
  };

  const res = await callGeminiJson({ apiKey: '   ', fetchImpl: mockFetch, userPrompt: 'hi' });
  assert.equal(res.configured, false);
  assert.equal(res.ok, false);
  assert.equal(res.data, null);

  const client = createBudgetedLlmClient({ apiKey: '', fetchImpl: mockFetch });
  assert.equal(client.configured, false);
  const out = await client.generateJson({ userPrompt: 'hi' });
  assert.equal(out, null);
  assert.equal(client.getStats().lastReason, 'unconfigured');
  assert.equal(called, 0);
});

test('free-llm: resolves AQ.* (Vertex -> AI Studio) vs AIza* (AI Studio) endpoints & env overrides', () => {
  assert.deepEqual(resolveGeminiEndpoints('AQ.test_vertex_key'), [VERTEX_BASE_URL, AI_STUDIO_BASE_URL]);
  assert.deepEqual(resolveGeminiEndpoints('AIzaSyTestKey123'), [AI_STUDIO_BASE_URL]);
  assert.deepEqual(resolveGeminiEndpoints('AIzaSyTestKey123', 'https://proxy.example.com/v1/'), [
    'https://proxy.example.com/v1'
  ]);
  assert.deepEqual(resolveGeminiEndpoints('AQ.test_key', AI_STUDIO_BASE_URL), [
    AI_STUDIO_BASE_URL,
    VERTEX_BASE_URL
  ]);
  assert.deepEqual(resolveCandidateModels(''), DEFAULT_GEMINI_MODELS);
  assert.deepEqual(resolveCandidateModels('gemini-4.0-flash'), [
    'gemini-4.0-flash',
    ...DEFAULT_GEMINI_MODELS
  ]);
});

test('free-llm: AQ.* key tries Vertex first and falls back to AI Studio on failure, stripping ```json fences', async () => {
  const visitedUrls = [];
  const bodies = [];
  const mockFetch = async (url, init) => {
    visitedUrls.push(url);
    if (init?.body) bodies.push(JSON.parse(init.body));
    if (url.startsWith(VERTEX_BASE_URL)) {
      return makeErrorResponse(403, 'Vertex endpoint disabled for key');
    }
    return makeGeminiSuccessResponse('```json\n{"ok":true,"msg":"hello"}\n```');
  };

  const res = await callGeminiJson({
    apiKey: 'AQ.secret_token_999',
    systemPrompt: 'sys',
    userPrompt: 'usr',
    fetchImpl: mockFetch,
    retryDelays: [0]
  });

  assert.equal(res.configured, true);
  assert.equal(res.ok, true);
  assert.equal(res.baseUrl, AI_STUDIO_BASE_URL);
  assert.equal(res.model, 'gemini-3.8-flash');
  assert.deepEqual(res.data, { ok: true, msg: 'hello' });
  // 优先尝试 Vertex 全部候选模型，再回落 AI Studio
  assert.ok(visitedUrls[0].startsWith(VERTEX_BASE_URL));
  assert.ok(visitedUrls.some((u) => u.startsWith(AI_STUDIO_BASE_URL)));
  // 强制 JSON 输出配置
  assert.equal(bodies[0].generationConfig.responseMimeType, 'application/json');
});

test('free-llm: falls back through model chain on 404 and dynamically discovers /models when all presets 404', async () => {
  const visited = [];
  const seenHeaders = [];
  const mockFetch = async (url, init) => {
    visited.push(url);
    seenHeaders.push(init?.headers || {});
    if (url.includes('/models?pageSize=100')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            models: [
              { name: 'models/gemini-4.1-flash-image', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-4.1-flash-tts', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-4.1-embedding', supportedGenerationMethods: ['embedContent'] },
              { name: 'models/gemini-4.0-flash-lite', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-4.0-flash-preview', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-4.0-flash', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-4.2-flash-live', supportedGenerationMethods: ['generateContent'] }
            ]
          };
        }
      };
    }
    if (url.includes('models/gemini-4.0-flash:generateContent')) {
      return makeGeminiSuccessResponse({ discovered: true });
    }
    return makeErrorResponse(404, 'Model not found');
  };

  const res = await callGeminiJson({
    apiKey: 'AIzaSyFakeKey',
    userPrompt: 'test',
    fetchImpl: mockFetch,
    retryDelays: [0]
  });

  assert.equal(res.ok, true);
  assert.equal(res.model, 'gemini-4.0-flash');
  assert.deepEqual(res.data, { discovered: true });
  assert.ok(visited.some((u) => u.includes('models/gemini-3.8-flash:generateContent')));
  assert.ok(visited.some((u) => u.includes('models/gemini-3.5-flash-lite:generateContent')));
  assert.ok(visited.some((u) => u.includes('models/gemini-2.5-flash:generateContent')));
  assert.ok(visited.some((u) => u.includes('/models?pageSize=100')));
  assert.ok(visited.every((u) => !u.includes('?key=') && !u.includes('&key=')));
  assert.ok(seenHeaders.every((h) => h['x-goog-api-key'] === 'AIzaSyFakeKey'));
});

test('free-llm: discoverGeminiFlashModels filters excluded modalities and ranks stable newer flash highest', async () => {
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      return {
        models: [
          { name: 'models/gemini-3.0-flash-vision', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3.0-flash-audio', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3.0-flash-tuning', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/imagen-3.0-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/veo-2.0-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-4.0-flash-lite', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-4.0-flash-preview', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-4.0-flash', supportedGenerationMethods: ['generateContent'] }
        ]
      };
    }
  });

  const list = await discoverGeminiFlashModels('AIzaKey', AI_STUDIO_BASE_URL, { fetchImpl: mockFetch });
  assert.deepEqual(list, ['gemini-4.0-flash', 'gemini-4.0-flash-preview', 'gemini-4.0-flash-lite', 'gemini-2.5-flash']);
});

test('free-llm: retries transient 429/503 with injectable retryDelays and handles AbortController timeout cleanly', async () => {
  let attempts = 0;
  const retryFetch = async () => {
    attempts += 1;
    if (attempts === 1) return makeErrorResponse(429, 'RESOURCE_EXHAUSTED');
    if (attempts === 2) return makeErrorResponse(503, 'Service unavailable');
    return makeGeminiSuccessResponse({ ok: 1 });
  };

  const res = await callGeminiJson({
    apiKey: 'AIzaKey',
    userPrompt: 'ping',
    fetchImpl: retryFetch,
    retryDelays: [0, 0]
  });
  assert.equal(res.ok, true);
  assert.equal(attempts, 3);

  // AbortController timeout test
  let abortedCount = 0;
  const slowFetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        abortedCount += 1;
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });

  const timeoutRes = await callGeminiJson({
    apiKey: 'AIzaSecretShouldNotLeak',
    userPrompt: 'ping',
    fallbackModels: ['gemini-3.8-flash'],
    fetchImpl: slowFetch,
    retryDelays: [0],
    timeoutMs: 25
  });
  assert.equal(timeoutRes.ok, false);
  assert.ok(abortedCount >= 2, 'should abort initial call and retry');
  assert.equal(timeoutRes.reason.includes('AIzaSecretShouldNotLeak'), false);
});

test('free-llm: createBudgetedLlmClient enforces maxCallsPerRun, sanitizes secrets, and never throws', async () => {
  let fetchCount = 0;
  const secretKey = 'AIzaSuperSecretKeyValue12345';
  const mockFetch = async () => {
    fetchCount += 1;
    if (fetchCount === 2) {
      throw new Error(`network failure for https://host?key=${secretKey}`);
    }
    return makeGeminiSuccessResponse({ n: fetchCount });
  };

  const client = createBudgetedLlmClient({
    apiKey: secretKey,
    maxCallsPerRun: 2,
    fallbackModels: ['gemini-3.8-flash'],
    fetchImpl: mockFetch,
    retryDelays: []
  });

  const r1 = await client.generateJson({ userPrompt: '1' });
  assert.deepEqual(r1, { n: 1 });

  const r2 = await client.generateJson({ userPrompt: '2' });
  assert.equal(r2, null);
  assert.equal(client.getStats().lastReason.includes(secretKey), false);

  // 第 3 次超预算，直接返回 null，不再调用 fetch
  const prevFetchCount = fetchCount;
  const r3 = await client.generateJson({ userPrompt: '3' });
  assert.equal(r3, null);
  assert.equal(fetchCount, prevFetchCount);
  assert.match(client.getStats().lastReason, /budget_exceeded/);
  assert.equal(stripJsonFence('```json\n{"a":1}\n```'), '{"a":1}');
  assert.deepEqual(parseJsonStrict('前缀说明 {"a":2} 后缀'), { a: 2 });
  assert.equal(sanitizeErrorMessage(`err ?key=${secretKey}`, secretKey).includes(secretKey), false);
});

// ============================================================================
// 2. Stage 2: sync-official-news.mjs 增量 AI 省流精读测试
// ============================================================================

test('sync-official-news: enrichNewsItemsWithAi reuses id cache, caps at 4 new calls, polishes terms & protects cache on failure', async () => {
  const prevItems = [
    {
      id: 'n1',
      titleEn: 'Old Cached News',
      aiTitleZh: '已有缓存中文标题',
      aiBullets: ['已有缓存要点一', '已有缓存要点二'],
      aiImpactTag: '白嫖福利',
      aiUpdatedAt: '2026-12-20T00:00:00.000Z'
    },
    {
      id: 'n2',
      titleEn: 'Partial Cache News',
      aiTitleZh: '旧部分标题缓存',
      aiUpdatedAt: '2026-12-20T00:00:00.000Z'
    }
  ];

  const incoming = [
    { id: 'n1', titleEn: 'Old Cached News', titleZh: '旧新闻', summaryZh: '', tag: '官方活动', publishDate: '2026-12-20', url: 'https://a/1' },
    { id: 'n2', titleEn: 'Partial Cache News', titleZh: '部分缓存', summaryZh: '', tag: '版本更新', publishDate: '2026-12-21', url: 'https://a/2' },
    { id: 'n3', titleEn: 'TH19 Balance Changes', titleZh: '19本平衡', summaryZh: '', tag: '平衡调整', publishDate: '2026-12-22', url: 'https://a/3' },
    { id: 'n4', titleEn: 'Craft Event', titleZh: '工坊活动', summaryZh: '', tag: '官方活动', publishDate: '2026-12-23', url: 'https://a/4' },
    { id: 'n5', titleEn: 'New Equipment', titleZh: '新装备', summaryZh: '', tag: '版本更新', publishDate: '2026-12-24', url: 'https://a/5' },
    { id: 'n6', titleEn: 'Sixth News Beyond Cap', titleZh: '超上限条目', summaryZh: '', tag: '官方公告', publishDate: '2026-12-24', url: 'https://a/6' }
  ];

  const calledPrompts = [];
  const mockLlm = {
    configured: true,
    async generateJson({ userPrompt }) {
      calledPrompts.push(userPrompt);
      if (userPrompt.includes('Partial Cache News')) {
        return null; // 模拟 AI 失败，验证不覆盖旧缓存
      }
      return {
        aiTitleZh: '19 号市政厅氏族战平衡调整超长标题测试超过二十四个字会被截断',
        aiBullets: [
          '1. 19号市政厅新增防御微调，飞龙小队血量略降',
          '- 氏族战联赛奖励提升，活动截至12月31日',
          '• 免费领取新设备稀有度升级矿石'
        ],
        aiImpactTag: '增强削弱'
      };
    }
  };

  const out = await enrichNewsItemsWithAi(incoming, prevItems, mockLlm, {
    maxNew: 4,
    nowIso: '2026-12-24T08:00:00.000Z'
  });

  // n1 命中缓存不调用；n2, n3, n4, n5 共调用 4 次；n6 超单次上限 4 条不调用
  assert.equal(calledPrompts.length, 4);
  assert.equal(calledPrompts.some((p) => p.includes('Old Cached News')), false);
  assert.equal(calledPrompts.some((p) => p.includes('Sixth News Beyond Cap')), false);

  // n1 完整保留旧缓存
  assert.equal(out[0].aiTitleZh, '已有缓存中文标题');
  assert.deepEqual(out[0].aiBullets, ['已有缓存要点一', '已有缓存要点二']);
  assert.equal(out[0].aiImpactTag, '白嫖福利');
  assert.equal(out[0].aiUpdatedAt, '2026-12-20T00:00:00.000Z');

  // n2 AI 失败，旧部分缓存未被覆盖删除
  assert.equal(out[1].aiTitleZh, '旧部分标题缓存');

  // n3 经过 polishCocChinese 且符合字数与枚举约束
  assert.ok(out[2].aiTitleZh.includes('19本大本营'));
  assert.ok(out[2].aiTitleZh.includes('部落战'));
  assert.ok(Array.from(out[2].aiTitleZh).length <= 24);
  assert.equal(out[2].aiBullets.length, 3);
  for (const b of out[2].aiBullets) {
    assert.ok(Array.from(b).length <= 45);
  }
  assert.ok(out[2].aiBullets[1].includes('部落对战联赛'));
  assert.ok(out[2].aiBullets[2].includes('新英雄装备稀有度'));
  assert.ok(ALLOWED_AI_IMPACT_TAGS.includes(out[2].aiImpactTag));
  assert.equal(out[2].aiUpdatedAt, '2026-12-24T08:00:00.000Z');

  // n6 未被调用，不注入空壳字段
  assert.equal(out[5].aiTitleZh, undefined);
  assert.equal(out[5].aiBullets, undefined);
});

// ============================================================================
// 3. Stage 3: enrich-live-armies-ai.mjs 增量配兵攻略与 30 天清理测试
// ============================================================================

test('enrich-live-armies-ai: enriches up to 6 new armies, enforces strict 3 steps & difficulty enum, and prunes off-list >30d entries', async () => {
  const nowIso = '2026-12-24T08:00:00.000Z';
  const liveArmies = {
    items: [
      { id: 'army_cached_old', townHall: 19, title: '在榜老配兵', style: 'ground', difficulty: '进阶' },
      { id: 'army_new_1', townHall: 19, title: '新配兵1', style: 'ground', difficulty: '简单' },
      { id: 'army_new_2', townHall: 19, title: '新配兵2（测试非法2步拦截）', style: 'air', difficulty: '困难' },
      { id: 'army_new_3', townHall: 18, title: '新配兵3', style: 'air', difficulty: '进阶' },
      { id: 'army_new_4', townHall: 18, title: '新配兵4', style: 'ground', difficulty: '进阶' },
      { id: 'army_new_5', townHall: 17, title: '新配兵5', style: 'ground', difficulty: '进阶' },
      { id: 'army_new_6', townHall: 17, title: '新配兵6', style: 'air', difficulty: '进阶' },
      { id: 'army_new_7', townHall: 16, title: '新配兵7（超6套上限）', style: 'air', difficulty: '进阶' }
    ]
  };

  const prevCache = {
    updatedAt: '2026-11-01T00:00:00.000Z',
    model: 'gemini-2.5-flash',
    items: {
      // 在榜且已超过 30 天 -> 必须保留
      army_cached_old: {
        summaryZh: '稳健地面平推流派',
        steps: ['两侧冰人清边', '主力带攻城中路推进', '进核心交咏王无敌与狂暴'],
        epicFallback: '无尖刺足球可用地震靴替代开墙',
        difficulty: '进阶操作',
        updatedAt: '2026-10-01T00:00:00.000Z'
      },
      // 下榜但在 30 天内（10 天前）-> 保留
      army_offlist_recent: {
        summaryZh: '近期下榜但仍留存',
        steps: ['第一步清边', '第二步推进', '第三步收尾'],
        epicFallback: '平民用永恒书卷即可',
        difficulty: '新手友好',
        updatedAt: '2026-12-14T00:00:00.000Z'
      },
      // 下榜超过 30 天（45 天前）-> 自动清理
      army_offlist_stale: {
        summaryZh: '陈旧下榜配兵',
        steps: ['一', '二', '三'],
        epicFallback: '无',
        difficulty: '高手向',
        updatedAt: '2026-11-09T00:00:00.000Z'
      }
    }
  };

  let callCount = 0;
  const mockLlm = {
    configured: true,
    getStats: () => ({ lastModel: 'gemini-3.8-flash' }),
    async generateJson({ userPrompt }) {
      callCount += 1;
      if (userPrompt.includes('新配兵2')) {
        return {
          summaryZh: '步骤残缺测试',
          steps: ['只有两步', '应该被拒绝'],
          epicFallback: '平替',
          difficulty: '高手向'
        };
      }
      return {
        summaryZh: '19号市政厅一字划推进稳三星流派，适合密集对称阵型以及各种大阵测试截断',
        steps: [
          '1. 两侧飞龙宝宝加蛮王快速清边断链',
          '2. 皮卡泰坦小队与部队发射器正面强推大本营',
          '3. 进核心遇双投石交永恒书卷无敌配狂暴冰冻收尾'
        ],
        epicFallback: '缺尖刺足球与动作人偶时，改带地震靴与天使木偶同样稳定',
        difficulty: '新手友好'
      };
    }
  };

  const result = await enrichArmiesWithAi(liveArmies, prevCache, mockLlm, {
    maxNew: 6,
    nowIso
  });

  // 缓存命中不调，新配兵1~6调用共6次，新配兵7不调
  assert.equal(callCount, 6);
  assert.equal(result.model, 'gemini-3.8-flash');
  assert.equal(result.updatedAt, nowIso);

  // 在榜老配兵与 30 天内下榜保留，超 30 天下榜清理
  assert.ok(result.items.army_cached_old);
  assert.ok(result.items.army_offlist_recent);
  assert.equal(result.items.army_offlist_stale, undefined);

  // 新配兵1 字段精确校验
  const a1 = result.items.army_new_1;
  assert.ok(a1);
  assert.ok(a1.summaryZh.includes('19本大本营'));
  assert.ok(Array.from(a1.summaryZh).length <= 40);
  assert.equal(a1.steps.length, 3);
  assert.ok(Array.from(a1.epicFallback).length <= 60);
  assert.ok(ALLOWED_ARMY_DIFFICULTIES.includes(a1.difficulty));
  assert.equal(a1.updatedAt, nowIso);

  // 新配兵2（仅2步）被拒绝，未污染结果
  assert.equal(result.items.army_new_2, undefined);
  // 新配兵7 超出6套上限未生成
  assert.equal(result.items.army_new_7, undefined);
});

// ============================================================================
// 4. Stage 4: generate-alliance-ai-brief.mjs 每日简报 + 赛前军师提示测试
// ============================================================================

test('generate-alliance-ai-brief: Beijing date cache, strengthCompare usage, same-war dedup, 3-war cap & ended-war cleanup', async () => {
  // UTC 2026-12-24 16:30 => 北京时间 2026-12-25 00:30
  assert.equal(getBeijingDateStr('2026-12-24T16:30:00.000Z'), '2026-12-25');
  assert.equal(getBeijingDateStr('2026-12-24T05:00:00.000Z'), '2026-12-24');

  const allianceLive = {
    memberDirectory: {
      '#P1': { name: '如来佛祖', clanName: '梦回大唐', donations: 112164 }
    },
    clans: {
      '#CLAN_PRIVATE': {
        tag: '#CLAN_PRIVATE',
        name: '梦回大唐',
        memberCount: 50,
        totalDonations: 130000,
        currentWar: { state: 'private' }
      },
      '#CLAN_INWAR_NEW': {
        tag: '#CLAN_INWAR_NEW',
        name: '云之巅',
        memberCount: 50,
        totalDonations: 90000,
        currentWar: {
          state: 'inWar',
          teamSize: 40,
          startTime: '20261224T120000.000Z',
          clan: { stars: 98, destructionPercentage: 91.2, remainingAttacks: 12 },
          opponent: { name: 'IronFist', stars: 95, destructionPercentage: 89.5, remainingAttacks: 8 },
          unattackedMembers: [{ tag: '#U1' }, { tag: '#U2' }],
          strengthCompare: {
            own: { th19Count: 35, avgTh: 18.8, avgHeroSum: 458, avgMaxedEpics: 7.5 },
            opponent: { th19Count: 30, avgTh: 18.4, avgHeroSum: 430, avgMaxedEpics: 6.0 },
            advantage: 'own',
            verdict: '六王总级 +28 · 满级史诗 +1.5 · 纸面占优'
          }
        }
      },
      '#CLAN_PREP_CACHED': {
        tag: '#CLAN_PREP_CACHED',
        name: '大唐天子',
        memberCount: 50,
        totalDonations: 108000,
        currentWar: {
          state: 'preparation',
          teamSize: 45,
          preparationStartTime: '20261223T104201.000Z',
          startTime: '20261224T094201.000Z',
          opponent: { name: 'TEAM_DEADLY' },
          strengthCompare: { advantage: 'even', verdict: '六王总级 +16 · 拼细节' }
        }
      },
      '#CLAN_PREP_NEW_1': {
        tag: '#CLAN_PREP_NEW_1',
        name: '圣翼',
        memberCount: 47,
        totalDonations: 60000,
        currentWar: {
          state: 'preparation',
          teamSize: 30,
          startTime: '20261224T130000.000Z',
          opponent: { name: 'DarkKnight' },
          strengthCompare: { advantage: 'opponent', verdict: '对手19本多3个' }
        }
      },
      '#CLAN_PREP_NEW_2': {
        tag: '#CLAN_PREP_NEW_2',
        name: '龙炎',
        memberCount: 50,
        totalDonations: 55000,
        currentWar: {
          state: 'preparation',
          teamSize: 35,
          preparationStartTime: '20261224T140000.000Z',
          opponent: { name: 'NovaClan' }
        }
      },
      '#CLAN_PREP_NEW_3_OVERCAP': {
        tag: '#CLAN_PREP_NEW_3_OVERCAP',
        name: '圣域',
        memberCount: 50,
        totalDonations: 52000,
        currentWar: {
          state: 'preparation',
          teamSize: 30,
          startTime: '20261224T150000.000Z',
          opponent: { name: 'OverCapOpp' }
        }
      }
    }
  };

  // 第 1 次运行：当天尚无简报；#CLAN_PREP_CACHED 已有同场提示；#CLAN_ENDED 战局已结束应被清理
  const prevBrief = {
    updatedAt: '2026-12-23T08:00:00.000Z',
    model: 'gemini-2.5-flash',
    dailyBrief: {
      date: '2026-12-23',
      title: '昨日旧简报',
      content: '昨日简报内容',
      copyText: '昨日复制文本',
      highlights: ['昨日亮点'],
      updatedAt: '2026-12-23T08:00:00.000Z'
    },
    warTips: {
      '#CLAN_PREP_CACHED': {
        warStartTime: '20261224T094201.000Z',
        opponentName: 'TEAM_DEADLY',
        focusTag: '稳二争三',
        tip: '已有同场赛前军师提示，不应重复调用模型。',
        updatedAt: '2026-12-23T12:00:00.000Z'
      },
      '#CLAN_ENDED': {
        warStartTime: '20261221T000000.000Z',
        opponentName: 'OldEnemy',
        focusTag: '已结束',
        tip: '旧战局应该被清理。',
        updatedAt: '2026-12-21T01:00:00.000Z'
      }
    }
  };

  const prompts = [];
  const mockLlm = {
    configured: true,
    getStats: () => ({ lastModel: 'gemini-3.8-flash' }),
    async generateJson({ systemPrompt, userPrompt }) {
      prompts.push({ systemPrompt, userPrompt });
      if (systemPrompt.includes('日常战报播报员')) {
        return {
          title: '12月24日 13盟活跃与开战快报',
          content: '今天兄弟部落整体氛围很稳，梦回大唐和大唐天子继续领跑捐兵榜，前排捐兵手输出拉满。战场上云之巅正在激战，目前领先3星且手里还有12刀余量，稳住收尾基本拿下；圣翼、龙炎等盟也进入备战期，大家记得提前核对援军和战力差，别留残刀。',
          copyText: '【12月24日 13盟快报】梦回大唐捐兵领跑，云之巅领先3星还剩12刀，备战各盟记得清援备战！',
          highlights: ['梦回大唐捐兵领跑', '云之巅领先3星余12刀', '多盟备战记得清援']
        };
      }
      return {
        focusTag: '优势平推加长截断',
        tip: '纸面战力占优，主力按号位直接平推清边拿三星。后段留2到3名高本机动补残，确保不漏星稳收胜局。'
      };
    }
  };

  const firstOut = await generateAllianceAiBrief(allianceLive, prevBrief, mockLlm, {
    nowIso: '2026-12-24T06:00:00.000Z',
    maxNewWarTips: 3
  });

  // 1次 dailyBrief + 最多 3 次 warTips（#CLAN_INWAR_NEW, #CLAN_PREP_NEW_1, #CLAN_PREP_NEW_2）
  assert.equal(prompts.length, 4);
  // 确认把 currentWar.strengthCompare 真实喂给了 LLM
  assert.ok(prompts.some((p) => p.userPrompt.includes('六王总级 +28')));
  // 确认 #CLAN_PREP_CACHED 未重复调用
  assert.equal(prompts.some((p) => p.userPrompt.includes('TEAM_DEADLY') && p.systemPrompt.includes('赛前军师')), false);

  assert.equal(firstOut.dailyBrief.date, '2026-12-24');
  assert.equal(firstOut.dailyBrief.highlights.length, 3);
  assert.ok(firstOut.dailyBrief.copyText.includes('13盟快报'));

  // 旧战局已清理
  assert.equal(firstOut.warTips['#CLAN_ENDED'], undefined);
  assert.equal(firstOut.warTips['#CLAN_PRIVATE'], undefined);
  // 缓存战局原样保留
  assert.equal(firstOut.warTips['#CLAN_PREP_CACHED'].tip, '已有同场赛前军师提示，不应重复调用模型。');
  // 战斗日优先生成且符合字数上限
  assert.ok(firstOut.warTips['#CLAN_INWAR_NEW']);
  assert.equal(firstOut.warTips['#CLAN_INWAR_NEW'].warStartTime, '20261224T120000.000Z');
  assert.equal(firstOut.warTips['#CLAN_INWAR_NEW'].opponentName, 'IronFist');
  assert.ok(Array.from(firstOut.warTips['#CLAN_INWAR_NEW'].focusTag).length <= 6);
  assert.ok(Array.from(firstOut.warTips['#CLAN_INWAR_NEW'].tip).length <= 100);
  // 第 4 场新战局超单次 3 场上限制，留待下轮补齐
  assert.equal(firstOut.warTips['#CLAN_PREP_NEW_3_OVERCAP'], undefined);

  // 第 2 次同日再跑：dailyBrief 命中北京时间当日缓存不再调，仅补齐剩余第 4 场 #CLAN_PREP_NEW_3_OVERCAP
  prompts.length = 0;
  const secondOut = await generateAllianceAiBrief(allianceLive, firstOut, mockLlm, {
    nowIso: '2026-12-24T10:00:00.000Z',
    maxNewWarTips: 3
  });
  assert.equal(prompts.length, 1);
  assert.ok(prompts[0].userPrompt.includes('OverCapOpp'));
  assert.equal(secondOut.dailyBrief.updatedAt, '2026-12-24T06:00:00.000Z');
  assert.ok(secondOut.warTips['#CLAN_PREP_NEW_3_OVERCAP']);

  // 第 3 次全部已缓存：0 次 LLM 调用
  prompts.length = 0;
  const thirdOut = await generateAllianceAiBrief(allianceLive, secondOut, mockLlm, {
    nowIso: '2026-12-24T12:00:00.000Z',
    maxNewWarTips: 3
  });
  assert.equal(prompts.length, 0);
  assert.equal(thirdOut.updatedAt, secondOut.updatedAt);

  // 回归：都城休赛期（全部 state=ended）严禁把上周 unfinishedCount 喂给 AI 催刀；仅统计 state=ongoing
  const raidEndedLive = {
    clans: {
      '#C1': { tag: '#C1', name: '梦回大唐', memberCount: 50, totalDonations: 10000, raidWeekend: { state: 'ended', unfinishedCount: 20 } }
    }
  };
  prompts.length = 0;
  await generateAllianceAiBrief(raidEndedLive, { dailyBrief: null, warTips: {} }, mockLlm, {
    nowIso: '2026-12-25T01:00:00.000Z'
  });
  assert.equal(prompts.length, 1);
  assert.ok(prompts[0].userPrompt.includes('当前休赛期'));
  assert.equal(prompts[0].userPrompt.includes('20 人次'), false);

  const raidOngoingLive = {
    clans: {
      '#C1': { tag: '#C1', name: '梦回大唐', memberCount: 50, totalDonations: 10000, raidWeekend: { state: 'ended', unfinishedCount: 20 } },
      '#C2': {
        tag: '#C2',
        name: '云之巅',
        memberCount: 50,
        totalDonations: 8000,
        raidWeekend: { state: 'ongoing', unfinishedCount: 7, endTime: '20261228T070000.000Z' }
      }
    }
  };
  prompts.length = 0;
  const fridayMorningOut = await generateAllianceAiBrief(raidEndedLive, { dailyBrief: null, warTips: {} }, mockLlm, {
    nowIso: '2026-12-25T01:00:00.000Z'
  });
  assert.equal(fridayMorningOut.dailyBrief.raidPhase, 'off');

  // I-1 回归：同一天（2026-12-25）下午 15:00 都城开打（off -> ongoing），必须重新生成日报而非复用上午缓存
  prompts.length = 0;
  const fridayEveningOut = await generateAllianceAiBrief(raidOngoingLive, fridayMorningOut, mockLlm, {
    nowIso: '2026-12-25T08:00:00.000Z'
  });
  assert.equal(prompts.length, 1);
  assert.equal(fridayEveningOut.dailyBrief.raidPhase, 'ongoing');
  assert.ok(prompts[0].userPrompt.includes('进行中 1 盟，本轮当前未满刀共 7 人次'));

  // I-1 回归：同一天（2026-12-25）内 raidPhase 未变，直接命中缓存 0 调用
  prompts.length = 0;
  await generateAllianceAiBrief(raidOngoingLive, fridayEveningOut, mockLlm, {
    nowIso: '2026-12-25T10:00:00.000Z'
  });
  assert.equal(prompts.length, 0);

  // I-1 + Minor #3/#10 回归：
  // - stale=true 但仍在 endTime 之前时仍判为 ongoing（避免突袭中途因短暂拉取失败误切休赛期）
  // - stale=true 且无 endTime，或 endTime 已过期时，判为非 ongoing，触发 ongoing -> off 重刷
  const staleMidWeekend = { state: 'ongoing', stale: true, unfinishedCount: 15, endTime: '20261228T070000.000Z' };
  const staleNoEnd = { state: 'ongoing', stale: true, unfinishedCount: 15 };
  const expiredRaid = { state: 'ongoing', unfinishedCount: 9, endTime: '20261225T070000.000Z' };
  assert.equal(isRaidWeekendOngoing(staleMidWeekend, Date.parse('2026-12-25T08:00:00Z')), true);
  assert.equal(isRaidWeekendOngoing(staleNoEnd, Date.parse('2026-12-25T08:00:00Z')), false);
  assert.equal(isRaidWeekendOngoing(expiredRaid, Date.parse('2026-12-25T08:00:00Z')), false);

  const staleOrExpiredRaidLive = {
    clans: {
      '#C1': { tag: '#C1', name: '梦回大唐', memberCount: 50, totalDonations: 10000, raidWeekend: staleNoEnd },
      '#C2': { tag: '#C2', name: '云之巅', memberCount: 50, totalDonations: 8000, raidWeekend: expiredRaid }
    }
  };
  prompts.length = 0;
  const mondayEndOut = await generateAllianceAiBrief(staleOrExpiredRaidLive, fridayEveningOut, mockLlm, {
    nowIso: '2026-12-25T08:00:00.000Z'
  });
  assert.equal(prompts.length, 1);
  assert.equal(mondayEndOut.dailyBrief.raidPhase, 'off');
  assert.ok(prompts[0].userPrompt.includes('当前休赛期'));

  // 回归反例：历史旧日报缺少 raidPhase 字段，且当前也是 off 休赛期时，命中当日缓存 0 次调用
  const legacyNoPhaseBrief = {
    updatedAt: '2026-12-25T01:00:00.000Z',
    model: 'gemini-3.5-flash-lite',
    dailyBrief: {
      date: '2026-12-25',
      title: '旧结构日报',
      content: '休赛期内容',
      copyText: '休赛期复制',
      highlights: ['亮点1'],
      updatedAt: '2026-12-25T01:00:00.000Z'
    },
    warTips: {}
  };
  prompts.length = 0;
  await generateAllianceAiBrief(raidEndedLive, legacyNoPhaseBrief, mockLlm, {
    nowIso: '2026-12-25T05:00:00.000Z'
  });
  assert.equal(prompts.length, 0);
});

// ============================================================================
// 5. 骨架 JSON 与 GitHub Actions 工作流配置核验
// ============================================================================

test('deliverables: skeleton JSON files are valid and GitHub workflows wire AI steps safely', () => {
  const armiesAi = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'web/data/live-armies-ai.json'), 'utf8'));
  assert.equal(typeof armiesAi.updatedAt, 'string');
  assert.equal(typeof armiesAi.model, 'string');
  assert.equal(typeof armiesAi.items, 'object');
  assert.notEqual(armiesAi.items, null);

  const briefAi = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'web/data/alliance-ai-brief.json'), 'utf8'));
  assert.equal(typeof briefAi.updatedAt, 'string');
  assert.equal(typeof briefAi.model, 'string');
  assert.ok(briefAi.dailyBrief === null || typeof briefAi.dailyBrief === 'object');
  assert.equal(typeof briefAi.warTips, 'object');
  assert.notEqual(briefAi.warTips, null);

  const deployYml = fs.readFileSync(path.join(ROOT_DIR, '.github/workflows/sync-and-deploy.yml'), 'utf8');
  assert.ok(deployYml.includes('scripts/lib/free-llm.mjs'));
  assert.ok(deployYml.includes('scripts/enrich-live-armies-ai.mjs'));
  assert.ok(deployYml.includes('node scripts/enrich-live-armies-ai.mjs'));
  assert.ok(deployYml.includes('web/data/live-armies-ai.json'));
  assert.ok(deployYml.includes('GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}'));

  const allianceYml = fs.readFileSync(path.join(ROOT_DIR, '.github/workflows/sync-alliance-live.yml'), 'utf8');
  assert.ok(allianceYml.includes('node scripts/generate-alliance-ai-brief.mjs'));
  assert.ok(allianceYml.includes('web/data/alliance-ai-brief.json'));
  assert.ok(allianceYml.includes('continue-on-error: true'));
  assert.ok(allianceYml.includes('GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}'));
});

// ============================================================================
// 6. Codex 复核边界回归（HTTP 预算、Vertex 跳过发现、畸形 JSON、数字保留、战局过渡、lastSeenAt）
// ============================================================================

test('codex regressions: hard HTTP request budget, Vertex discovery skip, standalone discovery secret redaction', async () => {
  // #1: AQ. 密钥 + 429 风暴，预算 maxCallsPerRun=1 / maxHttpRequestsPerRun=2 时实际 HTTP 请求严格 <= 2
  let httpCalls = 0;
  const stormyFetch = async () => {
    httpCalls += 1;
    return makeErrorResponse(429, 'RESOURCE_EXHAUSTED');
  };
  const client = createBudgetedLlmClient({
    apiKey: 'AQ.storm_secret_key_xyz',
    maxCallsPerRun: 1,
    maxHttpRequestsPerRun: 2,
    fetchImpl: stormyFetch,
    retryDelays: [0, 0]
  });
  const out = await client.generateJson({ userPrompt: 'test' });
  assert.equal(out, null);
  assert.equal(httpCalls, 2);
  assert.equal(client.getStats().callsUsed, 1);
  assert.equal(client.getStats().httpRequestsUsed, 2);

  // #2 + Minor: Vertex 端点以及路径伪装的非官方域名均不触发 /models 列表请求
  let vertexListCalled = false;
  const vertexOnly = await discoverGeminiFlashModels('AQ.secret', VERTEX_BASE_URL, {
    fetchImpl: async () => {
      vertexListCalled = true;
      return { ok: true, status: 200, async json() { return { models: [] }; } };
    }
  });
  assert.deepEqual(vertexOnly, []);
  const spoofedHost = await discoverGeminiFlashModels('AIzaKey', 'https://evil.example.com/generativelanguage.googleapis.com', {
    fetchImpl: async () => {
      vertexListCalled = true;
      return { ok: true, status: 200, async json() { return { models: [] }; } };
    }
  });
  assert.deepEqual(spoofedHost, []);
  assert.equal(vertexListCalled, false);

  // Minor #1 + Important #3: discoverGeminiFlashModels 网络异常与 res.json() 解析异常均脱敏不泄露密钥
  await assert.rejects(
    () =>
      discoverGeminiFlashModels('AIzaTopSecretLeak999', AI_STUDIO_BASE_URL, {
        fetchImpl: async () => {
          throw new Error('connect failed with AIzaTopSecretLeak999');
        }
      }),
    (err) => !String(err.message).includes('AIzaTopSecretLeak999')
  );
  await assert.rejects(
    () =>
      discoverGeminiFlashModels('AIzaJsonSecret888', AI_STUDIO_BASE_URL, {
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          async json() {
            throw new Error('bad json body AIzaJsonSecret888');
          }
        })
      }),
    (err) => !String(err.message).includes('AIzaJsonSecret888')
  );
});

test('codex regressions: malformed JSON objects never crash/pollute cache, leading digits preserved, prep->inWar dedup & lastSeenAt', async () => {
  // #3 + #4: 公告畸形对象不抛错不污染旧缓存，且 "50%折扣" / "12月25日结束" 数字不被误删
  const hostileLlm = {
    configured: true,
    async generateJson({ userPrompt }) {
      if (userPrompt.includes('BadObj')) {
        return { aiTitleZh: { toString: 1 }, aiBullets: [{}] };
      }
      return {
        aiTitleZh: '年底大促活动',
        aiBullets: ['1. 2.5倍奖励限时开启', '12:30结束别错过', '-10%生命值调整'],
        aiImpactTag: '白嫖福利'
      };
    }
  };
  const newsRes = await enrichNewsItemsWithAi(
    [
      { id: 'n_bad', titleEn: 'BadObj', titleZh: '旧公告', url: 'https://supercell.com/a' },
      { id: 'n_num', titleEn: 'Promo', titleZh: '促销', url: 'https://supercell.com/b' }
    ],
    [{ id: 'n_bad', aiTitleZh: '保留旧标题' }],
    hostileLlm,
    { maxNew: 4, nowIso: '2026-12-24T08:00:00.000Z' }
  );
  assert.equal(newsRes[0].aiTitleZh, '保留旧标题');
  assert.deepEqual(newsRes[1].aiBullets, ['2.5倍奖励限时开启', '12:30结束别错过', '-10%生命值调整']);

  // #3 + #4 + Minor #2: 配兵保留数字前缀 + 在榜超过 30 天刚下榜不被立刻清理（依赖 lastSeenAt）
  const armyLlm = {
    configured: true,
    async generateJson() {
      return {
        summaryZh: '稳三流派',
        steps: ['1. 2只气球探雷清边', '2) 50%摧毁前开无敌', '3、12点钟方向收尾'],
        epicFallback: '可用平民装备替代',
        difficulty: '进阶操作'
      };
    }
  };
  const armyStep1 = await enrichArmiesWithAi(
    [
      { id: 'a_long', townHall: 19, title: '长青流派' },
      { id: 'a_new', townHall: 19, title: '新流派' }
    ],
    {
      updatedAt: '2026-11-01T00:00:00.000Z',
      items: {
        a_long: {
          summaryZh: '旧长青',
          steps: ['步1', '步2', '步3'],
          epicFallback: '平替',
          difficulty: '新手友好',
          updatedAt: '2026-11-01T00:00:00.000Z'
        }
      }
    },
    armyLlm,
    { maxNew: 6, nowIso: '2026-12-24T08:00:00.000Z' }
  );
  assert.equal(armyStep1.items.a_long.lastSeenAt, '2026-12-24');
  assert.deepEqual(armyStep1.items.a_new.steps, ['2只气球探雷清边', '50%摧毁前开无敌', '12点钟方向收尾']);

  // 恰好第 30 天（2026-12-24 -> 2027-01-23 08:00）下榜仍须保留，超过 30 天才清理
  const armyStep2 = await enrichArmiesWithAi([], armyStep1, { configured: false }, { nowIso: '2027-01-23T08:00:00.000Z' });
  assert.ok(armyStep2.items.a_long, 'off-list army at exact 30-day boundary must be retained');
  const armyStep3 = await enrichArmiesWithAi([], armyStep1, { configured: false }, { nowIso: '2027-01-24T08:00:00.000Z' });
  assert.equal(armyStep3.items.a_long, undefined);

  // #3 + #5: 战局准备日 -> 战斗日过渡不重复调 LLM，缺时间战局跳过，畸形 content={} 不污染旧简报
  let briefCalls = 0;
  const briefLlm = {
    configured: true,
    async generateJson({ userPrompt }) {
      briefCalls += 1;
      if (userPrompt.includes('北京时间日期')) {
        return { title: '坏简报', content: {}, highlights: [{}] };
      }
      return { focusTag: '稳二争三', tip: '前排稳拿二星。主力补三星。' };
    }
  };
  const prepAlliance = {
    clans: [
      {
        tag: '#C1',
        name: '梦回大唐',
        currentWar: {
          state: 'preparation',
          preparationStartTime: '20261224T010000.000Z',
          startTime: '',
          opponent: { name: 'Opp1' }
        }
      },
      {
        tag: '#C_NOTIME',
        name: '无时间盟',
        currentWar: {
          state: 'inWar',
          preparationStartTime: '',
          startTime: '',
          opponent: { name: 'OppEmpty' }
        }
      }
    ]
  };
  const prevWithBrief = {
    updatedAt: '2026-12-23T08:00:00.000Z',
    dailyBrief: { date: '2026-12-23', title: '昨日旧简报', content: '保留内容', copyText: '保留内容', highlights: ['昨日亮点'] },
    warTips: {}
  };
  const resPrep = await generateAllianceAiBrief(prepAlliance, prevWithBrief, briefLlm, {
    nowIso: '2026-12-24T06:00:00.000Z'
  });
  // 畸形 dailyBrief 被丢弃并保留昨日旧简报；#C1 生成 1 次，#C_NOTIME 因无时间被跳过
  assert.equal(resPrep.dailyBrief.title, '昨日旧简报');
  assert.ok(resPrep.warTips['#C1']);
  assert.equal(resPrep.warTips['#C_NOTIME'], undefined);

  // 过渡到战斗日（补齐 startTime，preparationStartTime 不变）：必须命中同场缓存，0 次 warTip 新调用！
  const prevSameDay = {
    ...resPrep,
    dailyBrief: { ...resPrep.dailyBrief, date: '2026-12-24' }
  };
  // 若中间某次同步该活跃战局暂时缺失时间戳，保留已有缓存不误删
  const tempMissingTime = await generateAllianceAiBrief(
    { clans: [{ tag: '#C1', name: '梦回大唐', currentWar: { state: 'inWar', preparationStartTime: '', startTime: '' } }] },
    prevSameDay,
    briefLlm,
    { nowIso: '2026-12-24T10:00:00.000Z' }
  );
  assert.ok(tempMissingTime.warTips['#C1']);

  const battleAlliance = {
    clans: [
      {
        tag: '#C1',
        name: '梦回大唐',
        currentWar: {
          state: 'inWar',
          preparationStartTime: '20261224T010000.000Z',
          startTime: '20261225T010000.000Z',
          opponent: { name: 'Opp1' }
        }
      }
    ]
  };
  briefCalls = 0;
  const resBattle = await generateAllianceAiBrief(battleAlliance, tempMissingTime, briefLlm, {
    nowIso: '2026-12-24T12:00:00.000Z'
  });
  assert.equal(briefCalls, 0);
  assert.equal(resBattle.warTips['#C1'].warStartTime, '20261225T010000.000Z');
  assert.equal(resBattle.warTips['#C1'].preparationStartTime, '20261224T010000.000Z');
});

test('free-llm: createBudgetedLlmClient remembers sticky winning model & endpoint to skip repeated fallbacks', async () => {
  const visited = [];
  const mockFetch = async (url) => {
    visited.push(url);
    if (url.includes('gemini-3.8-flash')) {
      return makeErrorResponse(404, 'Not found');
    }
    return makeGeminiSuccessResponse({ ok: true });
  };

  const client = createBudgetedLlmClient({
    apiKey: 'AIzaStickyKey',
    maxCallsPerRun: 3,
    fetchImpl: mockFetch,
    retryDelays: [0]
  });

  const r1 = await client.generateJson({ userPrompt: '1' });
  const r2 = await client.generateJson({ userPrompt: '2' });
  const r3 = await client.generateJson({ userPrompt: '3' });

  assert.deepEqual(r1, { ok: true });
  assert.deepEqual(r2, { ok: true });
  assert.deepEqual(r3, { ok: true });
  // 第1次试 3.8(404) -> 3.5-lite(200) 共2次；第2/3次直接命中 3.5-lite 各1次，总计 4 次 HTTP
  assert.equal(visited.length, 4);
  assert.equal(client.getStats().httpRequestsUsed, 4);
  assert.equal(client.getStats().lastModel, 'gemini-3.5-flash-lite');
});

test('news source fallback & game-events: preserves yt_* on feed failure and computes exact recurring countdowns', () => {
  // YouTube RSS 在云端返回 0 条时，必须保留旧缓存中的 yt_* 条目，不能退回旧博客日期
  const oldItems = [
    { id: 'yt_new', url: 'https://youtube.com/1', publishDate: '2026-12-23', titleEn: 'Control Heroes' },
    { id: 'blog_1', url: 'https://supercell.com/1', publishDate: '2026-12-09', titleEn: 'Craft Event' }
  ];
  const mergedWhenYtEmpty = mergeNewsSourcesWithFallback(
    [{ id: 'blog_1', url: 'https://supercell.com/1', publishDate: '2026-12-09', titleEn: 'Craft Event' }],
    [],
    oldItems,
    16
  );
  assert.equal(mergedWhenYtEmpty.length, 2);
  assert.equal(mergedWhenYtEmpty[0].id, 'yt_new');
  assert.equal(mergedWhenYtEmpty[0].publishDate, '2026-12-23');

  // 2026-12-24 16:05 北京时间（UTC 08:05）：部落竞赛进行中，剩余 3天 23小时
  const nowMs = Date.parse('2026-12-24T08:05:00Z');
  const events = getRecurringGameEvents(nowMs);
  const cg = events.find((e) => e.id === 'recurring_clan_games');
  assert.equal(cg.status, 'active');
  assert.equal(cg.countdownLabel, '剩 3天 23小时');
  assert.equal(formatEventCountdown(3 * 86400000 + 23 * 3600000), '3天 23小时');

  // 自动提炼 16 天内官方限时活动 + 过滤已过期活动
  const extracted = extractRecentSpecialEvents(
    [
      {
        id: 'yt_hero',
        tag: '官方视频',
        titleEn: 'Take direct control of your Heroes in a special challenge campaign!',
        titleZh: '掌控英雄挑战活动开启',
        publishDate: '2026-12-23',
        url: 'https://youtube.com/shorts/1'
      },
      {
        id: 'old_ev',
        tag: '官方活动',
        titleEn: 'Old Event',
        titleZh: '过期活动',
        publishDate: '2026-11-01',
        url: 'https://supercell.com/old'
      }
    ],
    '2026-12-24T08:00:00Z'
  );
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].id, 'ev_yt_hero');

  const liveSpecial = filterLiveSpecialEvents(
    [
      { id: 'ok', title: '掌控英雄', endsAt: '2026-12-31T08:00:00Z' },
      { id: 'expired', title: '已结束', endsAt: '2026-12-20T08:00:00Z' }
    ],
    nowMs
  );
  assert.equal(liveSpecial.length, 1);
  assert.equal(liveSpecial[0].id, 'ok');
});
