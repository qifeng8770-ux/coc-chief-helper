import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  AI_ADVISOR_PRESETS,
  buildVillageAdvisorContext,
  buildGlobalMetaAdvisorContext,
  validateAdvisorQuestion,
  sanitizeAdvisorHistory,
  formatAdvisorAnswerHtml,
  fetchAiAdvisorQuota,
  askAiAdvisor
} from '../web/js/core/ai-advisor.js';
import {
  SAMPLE_EXPORT_JSON,
  parseVillageExportJson
} from '../web/js/core/village-parser.js?v=20261224-20';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const TEST_CFG = {
  url: 'https://demo-coc.supabase.co/',
  anonKey: 'sb_publishable_demo_anon_key'
};

const TEST_SESSION = {
  accessToken: 'jwt_user_access_token_xyz',
  refreshToken: 'jwt_user_refresh_token_abc',
  user: { id: 'user-uuid-100', email: 'chief@example.com' }
};

function withMockFetch(handler, fn) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = originalFetch;
    });
}

function makeJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    async text() {
      return body === null || body === undefined ? '' : JSON.stringify(body);
    }
  };
}

// ============================================================================
// 1. 预设场景定义
// ============================================================================

test('AI_ADVISOR_PRESETS: exports 4 expected presets with id, label and prompt', () => {
  assert.equal(AI_ADVISOR_PRESETS.length, 4);
  assert.deepEqual(
    AI_ADVISOR_PRESETS.map((p) => p.id),
    ['diagnose_village', 'match_army', 'equip_priority', 'war_attack_tip']
  );
  for (const preset of AI_ADVISOR_PRESETS) {
    assert.ok(preset.label.length >= 4);
    assert.ok(preset.prompt.length >= 20);
  }
});

// ============================================================================
// 2. buildVillageAdvisorContext 白名单提取与隐私防泄漏
// ============================================================================

test('buildVillageAdvisorContext: extracts whitelisted fields and strips sensitive privacy fields', () => {
  const profile = {
    townHall: 19,
    email: 'secret-chief@example.com',
    accessToken: 'secret_jwt_should_never_leak',
    refreshToken: 'secret_refresh_should_never_leak',
    userId: 'private-uid-999',
    heroes: [
      { name: '野蛮人之王', level: 100, upgrading: false, secretNote: 'hidden' },
      { name: '弓箭女皇', level: 100, upgrading: true }
    ],
    readyEpics: [{ label: '电击靴', level: 24, extraSecret: 'no' }],
    lowLevelEpics: [{ label: '火球', level: 15 }],
    activeUpgrades: [{ name: '投石炮', targetLevel: 7, timerText: '3天4小时' }],
    underleveledDefenses: [{ name: '防空火箭', minLevel: 7, maxLevel: 16, count: 1 }]
  };

  const officialPlayer = {
    email: 'official-secret@example.com',
    token: 'tok_leak_test',
    th: 18
  };

  const globalMeta = {
    equipmentMeta: {
      heroes: [
        {
          heroFullName: '大守护者',
          combos: [
            {
              equipments: [{ name: '永恒书卷' }, { name: '英雄火炬' }],
              threeStarRate: 37.5,
              usageRate: 55.2
            }
          ]
        }
      ]
    }
  };

  const ctx = buildVillageAdvisorContext(profile, officialPlayer, globalMeta);

  assert.equal(ctx.hasProfile, true);
  assert.equal(ctx.townHall, 19);
  assert.deepEqual(ctx.heroLevels, [
    { name: '野蛮人之王', level: 100, upgrading: false },
    { name: '弓箭女皇', level: 100, upgrading: true }
  ]);
  assert.deepEqual(ctx.readyEpics, [{ name: '电击靴', level: 24 }]);
  assert.deepEqual(ctx.missingEpics, [{ name: '火球', level: 15 }]);
  assert.deepEqual(ctx.activeUpgrades, [{ name: '投石炮', targetLevel: 7, timerText: '3天4小时' }]);
  assert.deepEqual(ctx.underleveledDefenses, [
    { name: '防空火箭', minLevel: 7, maxLevel: 16, count: 1 }
  ]);
  assert.deepEqual(ctx.topMetaCombos, [
    { hero: '大守护者', combo: '永恒书卷 + 英雄火炬', threeStarRate: 37.5, usageRate: 55.2 }
  ]);

  const serialized = JSON.stringify(ctx);
  assert.equal(serialized.includes('secret-chief@example.com'), false);
  assert.equal(serialized.includes('secret_jwt_should_never_leak'), false);
  assert.equal(serialized.includes('secret_refresh_should_never_leak'), false);
  assert.equal(serialized.includes('private-uid-999'), false);
  assert.equal(serialized.includes('tok_leak_test'), false);
  assert.equal(serialized.includes('hidden'), false);
});

test('buildVillageAdvisorContext: handles empty inputs and falls back to officialPlayer', () => {
  const emptyCtx = buildVillageAdvisorContext(null, null, null);
  assert.equal(emptyCtx.hasProfile, false);
  assert.equal(emptyCtx.townHall, null);
  assert.deepEqual(emptyCtx.heroLevels, []);
  assert.deepEqual(emptyCtx.topMetaCombos, []);

  const officialOnly = buildVillageAdvisorContext(
    null,
    {
      th: 17,
      heroes: [
        { name: 'Archer Queen', level: 95, village: 'home' },
        { name: 'Battle Machine', level: 35, village: 'builderBase' }
      ],
      equipment: [{ name: 'Electro Boots', level: 21, maxLevel: 27 }]
    },
    null
  );
  assert.equal(officialOnly.hasProfile, true);
  assert.equal(officialOnly.townHall, 17);
  assert.equal(officialOnly.heroLevels.length, 1);
  assert.equal(officialOnly.heroLevels[0].name, 'Archer Queen');
  assert.deepEqual(officialOnly.readyEpics, [{ name: 'Electro Boots', level: 21 }]);
});

// ============================================================================
// 3. validateAdvisorQuestion & sanitizeAdvisorHistory
// ============================================================================

test('validateAdvisorQuestion: fills default preset prompt, rejects empty and >600 chars', () => {
  const fromPreset = validateAdvisorQuestion('   ', 'diagnose_village');
  assert.equal(fromPreset.ok, true);
  assert.equal(fromPreset.text, AI_ADVISOR_PRESETS[0].prompt);
  assert.equal(fromPreset.error, '');

  const direct = validateAdvisorQuestion('  19本空军配什么宠？  ');
  assert.equal(direct.ok, true);
  assert.equal(direct.text, '19本空军配什么宠？');

  const emptyNoPreset = validateAdvisorQuestion('', '');
  assert.equal(emptyNoPreset.ok, false);
  assert.match(emptyNoPreset.error, /请输入/);

  const emptyBadPreset = validateAdvisorQuestion('', 'unknown_preset');
  assert.equal(emptyBadPreset.ok, false);

  const tooLong = validateAdvisorQuestion('战'.repeat(605));
  assert.equal(tooLong.ok, false);
  assert.equal(tooLong.text.length, 600);
  assert.match(tooLong.error, /600/);
});

test('sanitizeAdvisorHistory: keeps last 6 valid user/assistant items and truncates at 800 chars', () => {
  const noisy = [
    { role: 'system', content: 'ignore me' },
    { role: 'user', content: '   ' },
    null,
    { role: 'user', content: 'm1' },
    { role: 'assistant', content: 'm2' },
    { role: 'user', content: 'm3' },
    { role: 'assistant', content: 'm4' },
    { role: 'user', content: 'm5' },
    { role: 'assistant', content: 'm6' },
    { role: 'user', content: 'A'.repeat(950) },
    { role: 'assistant', content: 'm8' }
  ];

  const clean = sanitizeAdvisorHistory(noisy);
  assert.equal(clean.length, 6);
  assert.equal(clean[0].content, 'm3');
  assert.equal(clean[4].role, 'user');
  assert.equal(clean[4].content.length, 800);
  assert.equal(clean[5].content, 'm8');
  assert.deepEqual(sanitizeAdvisorHistory(null), []);
});

// ============================================================================
// 4. formatAdvisorAnswerHtml 防 XSS 与安全排版
// ============================================================================

test('formatAdvisorAnswerHtml: escapes all XSS payloads while rendering safe bold and lists', () => {
  const malicious = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(2)>',
    '点击 **<b>xss</b>** 和 <a href="javascript:alert(3)">链接</a>',
    '- 第一点：优先升 **电击靴** 到 21 级',
    '• 第二点：保留 "引号" & \'单引号\'',
    '1. 先清边再下 **大守护者**',
    '2. 冰冻留给投石炮'
  ].join('\n');

  const html = formatAdvisorAnswerHtml(malicious);

  // 严禁出现任何未转义危险标签
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('<img'), false);
  assert.equal(html.includes('<a '), false);
  assert.equal(html.includes('<b>'), false);

  // 确认实体已完整转义
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(2)&gt;'));
  assert.ok(html.includes('<strong>&lt;b&gt;xss&lt;/b&gt;</strong>'));
  assert.ok(html.includes('&quot;引号&quot; &amp; &#39;单引号&#39;'));

  // 确认安全排版正确
  assert.ok(html.includes('<ul><li>第一点：优先升 <strong>电击靴</strong> 到 21 级</li>'));
  assert.ok(html.includes('<ol><li>先清边再下 <strong>大守护者</strong></li><li>冰冻留给投石炮</li></ol>'));
  assert.equal(formatAdvisorAnswerHtml('   '), '');
});

// ============================================================================
// 5. fetchAiAdvisorQuota & askAiAdvisor 请求头、URL 安全与错误处理
// ============================================================================

test('fetchAiAdvisorQuota: calls RPC with apikey and Bearer header (no URL key)', async () => {
  const calls = [];
  const quota = await withMockFetch(
    async (url, init) => {
      calls.push({ url, init });
      return makeJsonResponse({
        allowed: true,
        used: 3,
        limit: 8,
        remaining: 5,
        usage_date: '2026-12-24',
        is_admin: false
      });
    },
    () => fetchAiAdvisorQuota(TEST_SESSION, TEST_CFG)
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://demo-coc.supabase.co/rest/v1/rpc/get_ai_advisor_quota');
  assert.equal(calls[0].url.includes('key='), false);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.apikey, TEST_CFG.anonKey);
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${TEST_SESSION.accessToken}`);
  assert.deepEqual(quota, {
    allowed: true,
    used: 3,
    limit: 8,
    remaining: 5,
    usage_date: '2026-12-24',
    is_admin: false
  });
});

test('askAiAdvisor: sends clean payload with Bearer header and returns parsed answer/quota', async () => {
  const calls = [];
  const result = await withMockFetch(
    async (url, init) => {
      calls.push({ url, init });
      return makeJsonResponse({
        answer: '优先把 **电击靴** 冲到 21 级。',
        followUps: ['下一步升火球还是火箭矛？', '19本配什么战宠？'],
        model: 'gemini-3.5-flash-lite',
        quota: {
          allowed: true,
          used: 1,
          limit: 8,
          remaining: 7,
          usage_date: '2026-12-24',
          is_admin: false
        }
      });
    },
    () =>
      askAiAdvisor(
        TEST_SESSION,
        {
          preset: 'equip_priority',
          question: '',
          history: [
            { role: 'system', content: 'hack' },
            { role: 'user', content: '我19本' }
          ],
          villageContext: { hasProfile: true, townHall: 19 }
        },
        TEST_CFG
      )
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://demo-coc.supabase.co/functions/v1/smart-api');
  assert.equal(calls[0].url.includes('key='), false);
  assert.equal(calls[0].init.headers.apikey, TEST_CFG.anonKey);
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${TEST_SESSION.accessToken}`);

  const sentBody = JSON.parse(calls[0].init.body);
  assert.equal(sentBody.preset, 'equip_priority');
  assert.equal(sentBody.question, AI_ADVISOR_PRESETS[2].prompt);
  assert.deepEqual(sentBody.history, [{ role: 'user', content: '我19本' }]);

  assert.equal(result.model, 'gemini-3.5-flash-lite');
  assert.equal(result.followUps.length, 2);
  assert.equal(result.quota.remaining, 7);
});

test('askAiAdvisor: translates 401, 404, 429, 503 and timeout into friendly Chinese errors and passes quota', async () => {
  // 401
  await assert.rejects(
    () =>
      withMockFetch(
        async () => makeJsonResponse({ error: 'unauthorized' }, 401),
        () => askAiAdvisor(TEST_SESSION, { question: '测试401' }, TEST_CFG)
      ),
    (err) => {
      assert.equal(err.status, 401);
      assert.match(err.message, /登录状态已过期/);
      return true;
    }
  );

  // 404
  await assert.rejects(
    () =>
      withMockFetch(
        async () => makeJsonResponse({ error: 'Not Found' }, 404),
        () => askAiAdvisor(TEST_SESSION, { question: '测试404' }, TEST_CFG)
      ),
    (err) => {
      assert.equal(err.status, 404);
      assert.equal(err.message, '云端 AI 军师服务正在部署生效中，请稍后再试');
      return true;
    }
  );

  // 429 with quota passthrough
  await assert.rejects(
    () =>
      withMockFetch(
        async () =>
          makeJsonResponse(
            {
              error: 'quota_exceeded',
              message: '今日免费问军师次数已用完（北京时间 00:00 重置）',
              quota: {
                allowed: false,
                used: 8,
                limit: 8,
                remaining: 0,
                usage_date: '2026-12-24',
                is_admin: false
              }
            },
            429
          ),
        () => askAiAdvisor(TEST_SESSION, { question: '测试429' }, TEST_CFG)
      ),
    (err) => {
      assert.equal(err.status, 429);
      assert.equal(err.code, 'quota_exceeded');
      assert.match(err.message, /次数已用完/);
      assert.equal(err.quota.remaining, 0);
      assert.equal(err.quota.limit, 8);
      return true;
    }
  );

  // 503 with refunded quota passthrough
  await assert.rejects(
    () =>
      withMockFetch(
        async () =>
          makeJsonResponse(
            {
              error: 'upstream_unavailable',
              message: 'AI 军师当前思考繁忙或线路波动，已自动退还本次次数，请稍后再试',
              quota: {
                allowed: true,
                used: 2,
                limit: 8,
                remaining: 6,
                usage_date: '2026-12-24',
                is_admin: false
              }
            },
            503
          ),
        () => askAiAdvisor(TEST_SESSION, { question: '测试503' }, TEST_CFG)
      ),
    (err) => {
      assert.equal(err.status, 503);
      assert.match(err.message, /退还/);
      assert.equal(err.quota.remaining, 6);
      return true;
    }
  );

  // 503 with unrefunded fallback message (must not falsely claim refunded)
  await assert.rejects(
    () =>
      withMockFetch(
        async () => makeJsonResponse({ error: 'upstream_unavailable' }, 503),
        () => askAiAdvisor(TEST_SESSION, { question: '测试503无文案' }, TEST_CFG)
      ),
    (err) => {
      assert.equal(err.status, 503);
      assert.equal(err.refunded, false);
      assert.doesNotMatch(err.message, /已自动退还/);
      return true;
    }
  );

  // Non-string answer object in 200 response must be rejected (prevents [object Object])
  await assert.rejects(
    () =>
      withMockFetch(
        async () => makeJsonResponse({ answer: { bad: 1 }, followUps: [] }, 200),
        () => askAiAdvisor(TEST_SESSION, { question: '测试畸形answer' }, TEST_CFG)
      ),
    (err) => {
      assert.equal(err.code, 'empty_answer');
      return true;
    }
  );

  // Timeout
  await assert.rejects(
    () =>
      withMockFetch(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () => {
              const abortErr = new Error('aborted');
              abortErr.name = 'AbortError';
              reject(abortErr);
            });
          }),
        () => askAiAdvisor(TEST_SESSION, { question: '测试超时' }, { ...TEST_CFG, timeoutMs: 60 })
      ),
    (err) => {
      assert.equal(err.code, 'timeout');
      assert.match(err.message, /超时（28 秒）/);
      return true;
    }
  );
});

// ============================================================================
// 6. SQL 与 Edge Function 文件安全契约检查
// ============================================================================

test('Contract: SQL and Edge Function meet all security, quota, model and zero-hardcoded-key rules', () => {
  const sqlPath = path.join(ROOT_DIR, 'docs/supabase-phase3-ai-advisor.sql');
  const fnPath = path.join(ROOT_DIR, 'supabase/functions/ai-advisor/index.ts');
  const corePath = path.join(ROOT_DIR, 'web/js/core/ai-advisor.js');

  const sql = fs.readFileSync(sqlPath, 'utf8');
  const fnCode = fs.readFileSync(fnPath, 'utf8');
  const coreCode = fs.readFileSync(corePath, 'utf8');

  // 真实解析器联测（I4 + I7）：parseVillageExportJson(SAMPLE_EXPORT_JSON) 准确映射施工目标等级 toLevel 与神话装备 unknownNewEquipments
  const parsedSample = parseVillageExportJson(SAMPLE_EXPORT_JSON);
  const sampleProfile = {
    importedAt: Date.now(),
    townHall: parsedSample.townHall,
    heroes: parsedSample.heroes,
    readyEpics: parsedSample.readyEpics,
    lowLevelEpics: parsedSample.lowLevelEpics,
    unknownNewEquipments: parsedSample.unknownNewEquipments,
    activeUpgrades: parsedSample.activeUpgrades,
    underleveledDefenses: parsedSample.underleveledDefenses
  };
  const realCtx = buildVillageAdvisorContext(sampleProfile, null, null);
  assert.equal(realCtx.hasProfile, true);
  assert.equal(realCtx.townHall, 19);
  assert.ok(realCtx.activeUpgrades.length > 0);
  assert.ok(realCtx.activeUpgrades.every((u) => u.targetLevel > 0), 'toLevel must be extracted into targetLevel');
  assert.ok(
    realCtx.mythicEquipments.some((e) => e.name.includes('暴风雪战斧') && e.level === 26),
    'mythicEquipments must include Blizzard Axe from unknownNewEquipments'
  );

  // 未导入村庄时（仅默认 townHall=19），hasProfile 必须为 false，且 buildGlobalMetaAdvisorContext 独立可用
  const defaultProfileOnly = buildVillageAdvisorContext({ townHall: 19, heroes: [], readyEpics: [] }, null, null);
  assert.equal(defaultProfileOnly.hasProfile, false);
  assert.equal(defaultProfileOnly.townHall, null);

  const metaOnly = buildGlobalMetaAdvisorContext({
    equipmentMeta: {
      date: '2026-12-22',
      overallThreeStarRate: 39.0,
      heroes: [
        {
          heroFullName: '大守护者',
          combos: [{ equipments: [{ name: '永恒书卷' }, { name: '英雄火炬' }], threeStarRate: 37.5, usageRate: 55.2 }]
        }
      ]
    }
  });
  assert.ok(metaOnly);
  assert.equal(metaOnly.date, '2026-12-22');
  assert.equal(metaOnly.topMetaCombos.length, 1);

  // sanitizeAdvisorHistory 必须排除 failed: true 的失败用户消息
  const cleanedHist = sanitizeAdvisorHistory([
    { role: 'user', content: '失败的问题', failed: true },
    { role: 'user', content: '成功的问题' },
    { role: 'assistant', content: '正常回答' }
  ]);
  assert.equal(cleanedHist.length, 2);
  assert.equal(cleanedHist[0].content, '成功的问题');

  // SQL 安全与幂等契约（C1 + I1）：
  // 1) 普通登录角色 authenticated 仅可查本人配额，严禁拥有 consume / refund 执行权限
  assert.match(sql, /drop function if exists public\.consume_ai_advisor_quota\(\)/i);
  assert.match(sql, /drop function if exists public\.refund_ai_advisor_quota\(\)/i);
  assert.match(sql, /create table if not exists public\.ai_usage_daily/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on table public\.ai_usage_daily/i);
  assert.match(sql, /grant select on table public\.ai_usage_daily to authenticated/i);
  assert.equal(/grant\s+(insert|update|delete)\s+on\s+table\s+public\.ai_usage_daily/i.test(sql), false);
  assert.equal(/grant\s+execute\s+on\s+function\s+public\.(consume|refund)_ai_advisor_quota[^\n]*to\s+(public|anon|authenticated)/i.test(sql), false);
  assert.match(sql, /public\.is_alliance_admin\(\)/i);
  assert.match(sql, /Asia\/Shanghai/);
  assert.match(sql, /create or replace function public\.get_ai_advisor_quota\(\)/i);
  assert.match(sql, /create or replace function public\.consume_ai_advisor_quota_for_user\(p_user_id uuid\)/i);
  assert.match(sql, /create or replace function public\.refund_ai_advisor_quota_for_user\(/i);
  assert.match(sql, /p_usage_date date/i);
  assert.match(sql, /revoke all on function public\.consume_ai_advisor_quota_for_user\(uuid\) from public, anon, authenticated/i);
  assert.match(sql, /revoke all on function public\.refund_ai_advisor_quota_for_user\(uuid, date\) from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.consume_ai_advisor_quota_for_user\(uuid\) to service_role/i);
  assert.match(sql, /grant execute on function public\.refund_ai_advisor_quota_for_user\(uuid, date\) to service_role/i);
  assert.match(sql, /on conflict \(user_id, usage_date\) do update/i);
  assert.match(sql, /call_count < v_limit/i);
  assert.match(sql, /greatest\(0, call_count - 1\)/i);
  assert.match(sql, /security definer/i);
  assert.match(sql, /set search_path = public, pg_temp/i);

  // Edge Function 契约（C1 + I1 + I2 + I6 + M1）
  assert.ok(fnCode.includes('https://qifeng8770-ux.github.io'));
  assert.ok(fnCode.includes('localhost'));
  assert.ok(fnCode.includes('127\\.0\\.0\\.1'));
  assert.ok(fnCode.includes('x-goog-api-key'));
  assert.ok(fnCode.includes('SUPABASE_SERVICE_ROLE_KEY'));
  assert.ok(fnCode.includes('TOTAL_REQUEST_BUDGET_MS'));
  assert.ok(fnCode.includes('REFUND_RESERVE_MS'));
  assert.ok(fnCode.includes('TOTAL_LLM_BUDGET_MS'));
  assert.ok(fnCode.includes('consume_ai_advisor_quota_for_user'));
  assert.ok(fnCode.includes('refund_ai_advisor_quota_for_user'));
  assert.ok(fnCode.includes('p_usage_date: quota.usage_date'));
  assert.ok(fnCode.includes("kind: 'service_error'"));
  assert.ok(fnCode.includes("typeof record.answer === 'string'"));
  assert.ok(fnCode.includes('quota_exceeded'));

  // 严禁在任意新建文件中硬编码真实 API Key 或把密钥拼入 URL ?key=
  for (const content of [sql, fnCode, coreCode]) {
    assert.equal(/[?&]key=/.test(content), false);
    assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(content), false);
    assert.equal(/AQ\.[0-9A-Za-z_-]{20,}/.test(content), false);
  }
});
