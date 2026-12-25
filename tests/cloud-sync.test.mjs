import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CLOUD_SYNC_CONFIG,
  isCloudSyncConfigured,
  isOfficialClashShareUrl,
  translateCloudError,
  signUpWithEmailPassword,
  signInWithEmailPassword,
  refreshCloudSession,
  signOutCloud,
  pullCloudProfile,
  pushCloudProfile,
  pushGrowthSnapshot,
  fetchGrowthSnapshots,
  mergeLocalAndCloudState,
  sanitizeHonorsCacheByTag,
  mergeHonorsCacheByTag,
  fetchAllianceBlacklist,
  fetchAllianceWarPlan,
  fetchAllianceSharedLinks,
  fetchChiefHonorsBoard,
  fetchMyChiefHonorCard,
  fetchAllianceDailyHistory,
  fetchMyAdminRole,
  fetchAllianceAdmins,
  addAllianceAdmin,
  removeAllianceAdmin,
  upsertAllianceBlacklistEntry,
  deleteAllianceBlacklistEntry,
  saveAllianceWarPlan,
  publishAllianceSharedLink,
  deleteAllianceSharedLink,
  fetchMyLikedLinkIds,
  toggleAllianceLinkLike,
  upsertMyChiefHonorCard,
  deleteMyChiefHonorCard,
  mergeBlacklistWithAlliance,
  buildGrowthChartSeries
} from '../web/js/core/cloud-sync.js';

import {
  buildPosterViewModel,
  loadImageSafe
} from '../web/js/core/honor-poster.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const TEST_CFG = {
  url: 'https://demo-coc.supabase.co/',
  anonKey: 'anon_public_test_key_123'
};

const TEST_SESSION = {
  accessToken: 'jwt_access_abc',
  refreshToken: 'jwt_refresh_xyz',
  user: { id: 'user-uuid-001', email: 'chief@example.com' }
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
// 1. 配置校验
// ============================================================================

test('isCloudSyncConfigured: validates https + non-empty anonKey and handles publishable key headers', () => {
  assert.equal(isCloudSyncConfigured(CLOUD_SYNC_CONFIG), true);
  assert.equal(isCloudSyncConfigured({ url: '', anonKey: '' }), false);
  assert.equal(isCloudSyncConfigured(null), false);
  assert.equal(isCloudSyncConfigured({ url: 'http://demo.supabase.co', anonKey: 'abc' }), false);
  assert.equal(isCloudSyncConfigured({ url: 'https://demo.supabase.co', anonKey: '' }), false);
  assert.equal(isCloudSyncConfigured({ url: 'https://demo.supabase.co', anonKey: '   ' }), false);
  assert.equal(isCloudSyncConfigured({ url: 'https://', anonKey: 'abc' }), false);
  assert.equal(isCloudSyncConfigured(TEST_CFG), true);
});

test('Auth: sb_publishable_ key omits non-JWT Authorization header on public signup/signin', async () => {
  const calls = [];
  const pubCfg = { url: 'https://demo.supabase.co', anonKey: 'sb_publishable_test_key' };
  await withMockFetch(
    async (url, init) => {
      calls.push({ url, init });
      return makeJsonResponse({
        access_token: 'tok_pub',
        refresh_token: 'ref_pub',
        expires_in: 3600,
        user: { id: 'uid-pub', email: 'pub@example.com' }
      });
    },
    async () => {
      await signInWithEmailPassword('pub@example.com', 'secret123', pubCfg);
    }
  );
  assert.equal(calls[0].init.headers.apikey, 'sb_publishable_test_key');
  assert.equal(calls[0].init.headers.Authorization, undefined);
});

// ============================================================================
// 2. 邮箱 + 密码 Auth 请求与中文错误映射
// ============================================================================

test('Auth: signUp, signIn, refreshCloudSession, signOutCloud send exact GoTrue REST requests', async () => {
  const calls = [];
  await withMockFetch(
    async (url, init) => {
      calls.push({ url, init });
      if (url.endsWith('/auth/v1/signup')) {
        return makeJsonResponse({
          access_token: 'tok_signup',
          refresh_token: 'ref_signup',
          expires_in: 3600,
          user: { id: 'uid-1', email: 'new@example.com' }
        });
      }
      if (url.endsWith('/auth/v1/token?grant_type=password')) {
        return makeJsonResponse({
          access_token: 'tok_signin',
          refresh_token: 'ref_signin',
          expires_at: 1900000000,
          user: { id: 'uid-1', email: 'new@example.com' }
        });
      }
      if (url.endsWith('/auth/v1/token?grant_type=refresh_token')) {
        return makeJsonResponse({
          access_token: 'tok_refreshed',
          refresh_token: 'ref_refreshed',
          expires_in: 3600,
          user: { id: 'uid-1', email: 'new@example.com' }
        });
      }
      if (url.endsWith('/auth/v1/logout')) {
        return makeJsonResponse(null, 204);
      }
      return makeJsonResponse({ message: 'unexpected' }, 404);
    },
    async () => {
      const signedUp = await signUpWithEmailPassword('  NEW@Example.com ', 'secret123', TEST_CFG);
      assert.equal(signedUp.accessToken, 'tok_signup');
      assert.equal(signedUp.refreshToken, 'ref_signup');
      assert.equal(signedUp.user.id, 'uid-1');
      assert.equal(signedUp.user.email, 'new@example.com');
      assert.equal(signedUp.needsEmailConfirm, false);

      const signedIn = await signInWithEmailPassword('new@example.com', 'secret123', TEST_CFG);
      assert.equal(signedIn.accessToken, 'tok_signin');
      assert.equal(signedIn.expiresAt, 1900000000 * 1000);

      const refreshed = await refreshCloudSession('ref_signin', TEST_CFG);
      assert.equal(refreshed.accessToken, 'tok_refreshed');

      const out = await signOutCloud('tok_refreshed', TEST_CFG);
      assert.deepEqual(out, { ok: true });
    }
  );

  assert.equal(calls.length, 4);
  assert.equal(calls[0].url, 'https://demo-coc.supabase.co/auth/v1/signup');
  assert.equal(calls[0].init.headers.apikey, TEST_CFG.anonKey);
  assert.deepEqual(JSON.parse(calls[0].init.body), { email: 'new@example.com', password: 'secret123' });

  assert.equal(calls[1].url, 'https://demo-coc.supabase.co/auth/v1/token?grant_type=password');
  assert.equal(calls[2].url, 'https://demo-coc.supabase.co/auth/v1/token?grant_type=refresh_token');
  assert.deepEqual(JSON.parse(calls[2].init.body), { refresh_token: 'ref_signin' });

  assert.equal(calls[3].url, 'https://demo-coc.supabase.co/auth/v1/logout');
  assert.equal(calls[3].init.headers.Authorization, 'Bearer tok_refreshed');
});

test('Auth: client validation & friendly Chinese error translation', async () => {
  await assert.rejects(() => signUpWithEmailPassword('bad-email', '123456', TEST_CFG), /邮箱格式不正确/);
  await assert.rejects(() => signUpWithEmailPassword('a@b.com', '12345', TEST_CFG), /密码长度至少需要 6 位/);
  await assert.rejects(() => signInWithEmailPassword('a@b.com', '123456', { url: '', anonKey: '' }), /未启用云同步/);

  await withMockFetch(
    async () => makeJsonResponse({ msg: 'User already registered', error_code: 'user_already_exists' }, 422),
    async () => {
      await assert.rejects(() => signUpWithEmailPassword('dup@example.com', '123456', TEST_CFG), /该邮箱已注册/);
    }
  );

  await withMockFetch(
    async () => makeJsonResponse({ error_description: 'Invalid login credentials' }, 400),
    async () => {
      await assert.rejects(() => signInWithEmailPassword('a@b.com', 'wrongpass', TEST_CFG), /邮箱或密码错误/);
    }
  );

  await withMockFetch(
    async () => {
      const abortErr = new Error('The operation was aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    },
    async () => {
      await assert.rejects(() => signInWithEmailPassword('a@b.com', '123456', TEST_CFG), /云端连接超时（8 秒）/);
    }
  );

  assert.match(translateCloudError('Email not confirmed', 400), /尚未完成验证/);
  assert.match(translateCloudError('Too many requests', 429), /操作过于频繁/);
  assert.match(translateCloudError('JWT expired', 401), /登录状态已过期/);
});

// ============================================================================
// 3. 云端档案与成长快照读写
// ============================================================================

test('Cloud Profile & Snapshots: pull/push use PostgREST headers, filters, and upsert preference', async () => {
  const calls = [];
  await withMockFetch(
    async (url, init) => {
      calls.push({ url, init });
      if (url.includes('/rest/v1/user_profiles?select=')) {
        return makeJsonResponse([
          {
            user_id: 'user-uuid-001',
            payload: { favoriteIds: ['fav_1'] },
            updated_at: '2026-12-24T01:00:00Z'
          }
        ]);
      }
      if (url.includes('/rest/v1/user_profiles?on_conflict=user_id')) {
        const sent = JSON.parse(init.body);
        return makeJsonResponse([sent], 201);
      }
      if (url.includes('/rest/v1/village_snapshots?on_conflict=id')) {
        const sent = JSON.parse(init.body);
        return makeJsonResponse([sent], 201);
      }
      if (url.includes('/rest/v1/village_snapshots?select=')) {
        return makeJsonResponse([
          {
            id: 'QCLJJRU08_2026-12-24',
            user_id: 'user-uuid-001',
            player_tag: '#QCLJJRU08',
            town_hall: 19,
            hero_sum: 448,
            ready_epics: 12,
            overall_pct: 86,
            snapshot: { id: 'QCLJJRU08_2026-12-24', maxWalls: 350, mythicCount: 1 },
            captured_at: '2026-12-24T02:00:00Z'
          }
        ]);
      }
      return makeJsonResponse([], 200);
    },
    async () => {
      const pulled = await pullCloudProfile(TEST_SESSION, TEST_CFG);
      assert.equal(pulled.userId, 'user-uuid-001');
      assert.deepEqual(pulled.payload, { favoriteIds: ['fav_1'] });

      const pushed = await pushCloudProfile(TEST_SESSION, { favoriteIds: ['fav_1', 'fav_2'] }, TEST_CFG);
      assert.equal(pushed.userId, 'user-uuid-001');
      assert.deepEqual(pushed.payload.favoriteIds, ['fav_1', 'fav_2']);

      const savedSnap = await pushGrowthSnapshot(
        TEST_SESSION,
        {
          id: 'QCLJJRU08_2026-12-24',
          tag: '#QCLJJRU08',
          th: 19,
          heroSum: 448,
          readyEpics: 12,
          overallPct: 86,
          at: '2026-12-24T02:00:00Z'
        },
        TEST_CFG
      );
      assert.equal(savedSnap.player_tag, '#QCLJJRU08');
      assert.equal(savedSnap.hero_sum, 448);

      const snaps = await fetchGrowthSnapshots(TEST_SESSION, 'qcljjru08', TEST_CFG);
      assert.equal(snaps.length, 1);
      assert.equal(snaps[0].tag, '#QCLJJRU08');
      assert.equal(snaps[0].heroSum, 448);
      assert.equal(snaps[0].maxWalls, 350);
    }
  );

  assert.equal(
    calls[0].url,
    'https://demo-coc.supabase.co/rest/v1/user_profiles?select=user_id,payload,updated_at&user_id=eq.user-uuid-001&limit=1'
  );
  assert.equal(calls[0].init.headers.Authorization, 'Bearer jwt_access_abc');

  assert.equal(calls[1].url, 'https://demo-coc.supabase.co/rest/v1/user_profiles?on_conflict=user_id');
  assert.equal(calls[1].init.headers.Prefer, 'resolution=merge-duplicates,return=representation');

  assert.equal(
    calls[3].url,
    'https://demo-coc.supabase.co/rest/v1/village_snapshots?select=id,player_tag,town_hall,hero_sum,ready_epics,overall_pct,snapshot,captured_at&player_tag=eq.%23QCLJJRU08&order=captured_at.desc&limit=40'
  );
});

test('pullCloudProfile returns null when remote user has no profile row yet', async () => {
  await withMockFetch(
    async () => makeJsonResponse([]),
    async () => {
      const pulled = await pullCloudProfile(TEST_SESSION, TEST_CFG);
      assert.equal(pulled, null);
    }
  );
});

// ============================================================================
// 4. Local-First 无损合并（严禁丢游客本地数据）
// ============================================================================

test('mergeLocalAndCloudState: preserves guest local data on first login into empty or populated cloud', () => {
  const localGuest = {
    profile: {
      tag: '#LOCAL88',
      townHall: 19,
      importedAt: 1735000000000,
      heroes: [{ key: 'aq', level: 101 }],
      progressStats: { heroes: { levelSum: 438, maxSum: 480, count: 6 } }
    },
    favoriteIds: ['layout_local_1', 'shared_fav'],
    customLinks: [
      { id: 'link_local', title: '我的私藏阵', url: 'https://link.clashofclans.com/a', updatedAt: '2026-12-23T10:00:00Z' },
      { id: 'link_conflict', title: '本地新版', url: 'https://link.clashofclans.com/b', updatedAt: '2026-12-24T08:00:00Z' }
    ],
    blacklist: [{ id: 'bl_1', tag: '#BAD1', reason: '本地记录', updatedAt: '2026-12-23T00:00:00Z' }],
    customMoments: [{ id: 'm_local', title: '首平19本', date: '2026-12-22', updatedAt: '2026-12-22T12:00:00Z' }],
    growthSnapshots: [{ id: 'snap_1', tag: '#LOCAL88', heroSum: 438, at: '2026-12-24T01:00:00Z' }]
  };

  // 场景 A：首次登录空白云端，本地游客数据 100% 保留
  const mergedEmptyCloud = mergeLocalAndCloudState(localGuest, {});
  assert.equal(mergedEmptyCloud.profile.tag, '#LOCAL88');
  assert.deepEqual(mergedEmptyCloud.favoriteIds, ['layout_local_1', 'shared_fav']);
  assert.equal(mergedEmptyCloud.customLinks.length, 2);
  assert.equal(mergedEmptyCloud.blacklist.length, 1);
  assert.equal(mergedEmptyCloud.customMoments.length, 1);
  assert.equal(mergedEmptyCloud.growthSnapshots.length, 1);

  // 场景 B：云端已有其他设备数据，合并后双方不丢且冲突取较新者
  const cloudExisting = {
    profile: {
      tag: '#LOCAL88',
      townHall: 19,
      updatedAt: '2026-12-24T09:00:00Z', // 比本地更新
      heroes: [{ key: 'aq', level: 102 }]
    },
    favoriteIds: ['shared_fav', 'layout_cloud_2'],
    customLinks: [
      { id: 'link_cloud', title: '另一台手机的阵', url: 'https://link.clashofclans.com/c', updatedAt: '2026-12-24T09:00:00Z' },
      { id: 'link_conflict', title: '云端旧版', url: 'https://link.clashofclans.com/b-old', updatedAt: '2026-12-20T08:00:00Z' }
    ],
    blacklist: [{ id: 'bl_2', tag: '#BAD2', reason: '云端记录', updatedAt: '2026-12-24T03:00:00Z' }],
    customMoments: [{ id: 'm_cloud', title: '联赛全三星', date: '2026-12-24', updatedAt: '2026-12-24T05:00:00Z' }],
    growthSnapshots: [
      { id: 'snap_1', tag: '#LOCAL88', heroSum: 440, at: '2026-12-24T06:00:00Z' },
      { id: 'snap_0', tag: '#LOCAL88', heroSum: 430, at: '2026-12-10T01:00:00Z' }
    ]
  };

  const merged = mergeLocalAndCloudState(localGuest, cloudExisting);
  // profile 云端较新胜出，同时同账号自动保留本地 progressStats
  assert.equal(merged.profile.heroes[0].level, 102);
  assert.equal(merged.profile.progressStats.heroes.levelSum, 438);
  // favoriteIds 并集去重
  assert.deepEqual(merged.favoriteIds, ['layout_local_1', 'shared_fav', 'layout_cloud_2']);
  // customLinks 并集且 link_conflict 本地较新胜出
  assert.equal(merged.customLinks.length, 3);
  assert.equal(merged.customLinks.find((x) => x.id === 'link_conflict').title, '本地新版');
  // blacklist & customMoments 均无损并集且按时间降序
  assert.deepEqual(
    merged.blacklist.map((x) => x.id),
    ['bl_2', 'bl_1']
  );
  assert.deepEqual(
    merged.customMoments.map((x) => x.id),
    ['m_cloud', 'm_local']
  );
  // growthSnapshots 同 id 取较新 440，并保留 snap_0
  assert.equal(merged.growthSnapshots.length, 2);
  assert.equal(merged.growthSnapshots[0].heroSum, 440);
  // 原对象未被原地修改
  assert.equal(localGuest.favoriteIds.length, 2);
});

// ============================================================================
// 5. 海报 ViewModel 纯函数边界测试
// ============================================================================

test('buildPosterViewModel: formats full TH19 profile with 6 heroes, <=6 equipments (mythic first), 4 KPIs, <=6 unlocked badges', () => {
  const vm = buildPosterViewModel({
    profile: {
      name: '长安首领',
      tag: 'qcljjru08',
      townHall: 19,
      heroes: [
        { key: 'bk', level: 100 },
        { key: 'aq', level: 101 },
        { key: 'gw', level: 85 },
        { key: 'rc', level: 48 },
        { key: 'mp', level: 80 },
        { key: 'dd', level: 24 }
      ],
      readyEpics: [
        { key: 'electro_boots', label: '闰土 · 电靴', level: 27, gameId: 90000040 },
        { key: 'spiky_ball', label: '蛮王 · 尖刺足球', level: 27, gameId: 90000014 },
        { key: 'fireball', label: '咏王 · 火球', level: 27, gameId: 90000022 },
        { key: 'rocket_spear', label: '闰土 · 火箭长矛', level: 27, gameId: 90000013 },
        { key: 'action_figure', label: '女王 · 动作人偶', level: 27, gameId: 90000048 },
        { key: 'meteor_staff', label: '亡灵王 · 流星法杖', level: 27, gameId: 90000049 },
        { key: 'revenge_deck', label: '龙爵 · 复仇牌组', level: 24, gameId: 90000060 }
      ],
      unknownNewEquipments: [{ id: 90000063, label: '蛮王 · 暴雪战斧（神话）', level: 33 }]
    },
    progress8D: {
      overallPct: 88,
      mode: 'full_json',
      dimensions: [{ key: 'heroes', label: '六王', pct: 91, available: true }]
    },
    highlights: {
      warStars: 1398,
      totalAttacks: 40,
      totalTriples: 30,
      tripleRate: 75,
      fastestTripleSec: 84,
      fastestTripleTarget: 'TH19',
      maxTripleStreak: 9,
      currentClanDays: 186,
      bestLegendTrophies: 5820
    },
    badges: [
      { id: 'b1', name: '百级女王', tier: 'gold', unlocked: true, requirement: '女王≥100' },
      { id: 'b2', name: '神话战斧', tier: 'mythic', unlocked: true, requirement: '拥有暴雪战斧' },
      { id: 'b3', name: '六王宗师', tier: 'gold', unlocked: true, requirement: '六王≥420' },
      { id: 'b4', name: '十九本先锋', tier: 'purple', unlocked: true, requirement: 'TH19' },
      { id: 'b5', name: '速推大师', tier: 'emerald', unlocked: true, requirement: '≤95秒三星' },
      { id: 'b6', name: '连三战神', tier: 'mythic', unlocked: true, requirement: '≥5连三' },
      { id: 'b7', name: '千星老兵', tier: 'gold', unlocked: true, requirement: '≥1000战星' },
      { id: 'b8', name: '未解锁徽章', tier: 'emerald', unlocked: false, requirement: '未达标' }
    ],
    titleInfo: { title: '19本神话战斧 · 铁血三星引擎', subtitle: '梦回大唐核心主力', tone: 'mythic' },
    clanName: '梦回大唐',
    now: new Date('2026-12-24T03:00:00Z')
  });

  assert.equal(vm.width, 1080);
  assert.equal(vm.height, 1440);
  assert.equal(vm.nickname, '长安首领');
  assert.equal(vm.tag, '#QCLJJRU08');
  assert.equal(vm.townHall, 19);
  assert.equal(vm.clanName, '梦回大唐');
  assert.equal(vm.overallPct, 88);
  assert.equal(vm.heroSum, 438);
  assert.equal(vm.heroes.length, 6);
  for (const h of vm.heroes) {
    assert.match(h.icon, /^\.\/assets\/heroes\/h_\d+\.png$/);
  }

  assert.equal(vm.equipments.length, 6);
  assert.equal(vm.equipments[0].rarity, 'mythic');
  assert.equal(vm.equipments[0].icon, './assets/equipment/e_63.png');
  for (const eq of vm.equipments) {
    assert.match(eq.icon, /^\.\/assets\/equipment\/e_\d+\.png$/);
  }

  assert.equal(vm.kpis.length, 4);
  assert.equal(vm.kpis[0].value, '1,398');
  assert.equal(vm.kpis[1].value, '75%');
  assert.equal(vm.kpis[2].value, '84秒');
  assert.equal(vm.kpis[3].value, '186 天');

  assert.equal(vm.badges.length, 6);
  assert.equal(vm.unlockedBadgeCount, 7);
  assert.equal(vm.totalBadgeCount, 8);
  assert.equal(vm.footer.watermark, 'coc-chief-helper');
});

test('buildPosterViewModel: handles empty/sparse inputs and KPI fallbacks cleanly without throwing', async () => {
  const vm = buildPosterViewModel({
    highlights: {
      maxTripleStreak: 6,
      bestLegendTrophies: 5412
    }
  });

  assert.equal(vm.heroes.length, 6);
  assert.equal(vm.heroSum, 0);
  assert.equal(vm.equipments.length, 0);
  assert.equal(vm.kpis.length, 4);
  assert.equal(vm.kpis[0].value, '--');
  assert.equal(vm.kpis[1].value, '--');
  assert.equal(vm.kpis[2].label, '最长连三');
  assert.equal(vm.kpis[2].value, '6 连三');
  assert.equal(vm.kpis[3].label, '历史最高杯');
  assert.equal(vm.kpis[3].value, '5,412');
  assert.equal(vm.badges.length, 0);
  assert.equal(vm.footer.watermark, 'coc-chief-helper');

  // Node 环境无 Image 对象时 loadImageSafe 应安全降级返回 null
  const img = await loadImageSafe('./assets/heroes/h_0.png', 200);
  assert.equal(img, null);
});

// ============================================================================
// 6. 交付物与前端零维护者配置残留静态检查
// ============================================================================

test('Deliverables & Hygiene: web modules contain zero maintainer secrets/config strings and docs/SQL exist', () => {
  const forbiddenTokens = [
    'SUPABASE_URL',
    'supabase-setup.sql',
    'supabase-phase2-alliance.sql',
    'COC_API_TOKEN',
    'Secrets'
  ];
  for (const rel of ['web/js/core/cloud-sync.js', 'web/js/core/honor-poster.js']) {
    const content = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
    for (const token of forbiddenTokens) {
      assert.equal(content.includes(token), false, `${rel} 不得包含维护者配置字样: ${token}`);
    }
  }

  const sql = fs.readFileSync(path.join(ROOT_DIR, 'docs/supabase-setup.sql'), 'utf8');
  assert.match(sql, /create table if not exists public\.user_profiles/i);
  assert.match(sql, /create table if not exists public\.village_snapshots/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /auth\.uid\(\)\s*=\s*user_id/i);

  const guide = fs.readFileSync(path.join(ROOT_DIR, 'docs/CLOUD_SYNC_SETUP.md'), 'utf8');
  assert.match(guide, /Confirm email/);
  assert.match(guide, /supabase-setup\.sql/);

  const workflow = fs.readFileSync(path.join(ROOT_DIR, '.github/workflows/sync-and-deploy.yml'), 'utf8');
  assert.match(workflow, /if:\s*vars\.SUPABASE_URL != '' && vars\.SUPABASE_ANON_KEY != ''/);
});

// ============================================================================
// 7. Phase 2: 快照主键 ${userId}_ 防冲突隔离
// ============================================================================

test('pushGrowthSnapshot: enforces ${userId}_ primary key prefix across users and avoids double-prefixing', async () => {
  const sentBodies = [];
  const sessionA = { accessToken: 'tok_a', user: { id: 'user-a', email: 'a@example.com' } };
  const sessionB = { accessToken: 'tok_b', user: { id: 'user-b', email: 'b@example.com' } };

  await withMockFetch(
    async (_url, init) => {
      const body = JSON.parse(init.body);
      sentBodies.push(body);
      return makeJsonResponse([body], 201);
    },
    async () => {
      const snapA = await pushGrowthSnapshot(
        sessionA,
        { id: 'DEMO_TH19_2026-12-24', tag: '#DEMO_TH19', th: 19, overallPct: 82, at: '2026-12-24T03:00:00Z' },
        TEST_CFG
      );
      const snapB = await pushGrowthSnapshot(
        sessionB,
        { id: 'DEMO_TH19_2026-12-24', tag: '#DEMO_TH19', th: 19, overallPct: 82, at: '2026-12-24T03:00:00Z' },
        TEST_CFG
      );
      const snapNoDouble = await pushGrowthSnapshot(
        sessionA,
        { id: 'user-a_DEMO_TH19_2026-12-24', tag: '#DEMO_TH19', th: 19, overallPct: 85, at: '2026-12-24T04:00:00Z' },
        TEST_CFG
      );

      assert.equal(snapA.id, 'user-a_DEMO_TH19_2026-12-24');
      assert.equal(snapB.id, 'user-b_DEMO_TH19_2026-12-24');
      assert.notEqual(snapA.id, snapB.id);
      assert.equal(snapNoDouble.id, 'user-a_DEMO_TH19_2026-12-24');
    }
  );

  assert.equal(sentBodies.length, 3);
  assert.equal(sentBodies[0].id, 'user-a_DEMO_TH19_2026-12-24');
  assert.equal(sentBodies[1].id, 'user-b_DEMO_TH19_2026-12-24');
  assert.equal(sentBodies[2].id, 'user-a_DEMO_TH19_2026-12-24');
});

// ============================================================================
// 8. Phase 2: 公开只读接口（游客仅带 apikey）与未建表 404/401 优雅降级
// ============================================================================

test('Phase 2 Public Reads: guest requests send only apikey header and normalize payloads', async () => {
  const calls = [];
  const pubCfg = { url: 'https://demo-coc.supabase.co', anonKey: 'sb_publishable_guest_key' };

  await withMockFetch(
    async (url, init) => {
      calls.push({ url, init });
      if (url.includes('/rest/v1/alliance_blacklist')) {
        return makeJsonResponse([
          {
            id: 'bl_SPY001',
            player_tag: 'spy001',
            player_name: '暗影间谍',
            category: '间谍嫌疑',
            reason: '部落战开打前退盟',
            reporter_name: '总管理员',
            reporter_clan: '梦回大唐',
            updated_at: '2026-12-24T02:00:00Z'
          }
        ]);
      }
      if (url.includes('/rest/v1/alliance_war_plans')) {
        return makeJsonResponse([
          {
            clan_tag: '#2RUUUJ8JJ',
            clan_name: '梦回大唐',
            plans: [{ pos: 1, target: '对位1号', note: '龙爵火球' }],
            updated_by_name: '长安副首领',
            updated_at: '2026-12-24T03:00:00Z'
          }
        ]);
      }
      if (url.includes('/rest/v1/alliance_shared_links')) {
        return makeJsonResponse([
          {
            id: 'sh_1',
            kind: 'layout',
            village: 'home',
            town_hall: 19,
            title: '19本回字防二星阵',
            url: 'https://link.clashofclans.com/cn?action=OpenLayout&id=TH19',
            note: '联赛实测防根骑',
            author_name: '小白龙',
            author_clan: '梦回大唐',
            author_tag: '#QCLJJRU08',
            user_id: 'user-uuid-001',
            likes_count: 15,
            created_at: '2026-12-24T01:00:00Z'
          }
        ]);
      }
      if (url.includes('/rest/v1/chief_honors_board')) {
        return makeJsonResponse([
          {
            user_id: 'user-uuid-001',
            player_tag: '#QCLJJRU08',
            nickname: '长安首领',
            clan_tag: '#2RUUUJ8JJ',
            clan_name: '梦回大唐',
            town_hall: 19,
            overall_pct: 91,
            hero_sum: 452,
            ready_epics: 14,
            mythic_count: 1,
            unlocked_badges: 10,
            war_stars: 1480,
            triple_rate: 76.5,
            fastest_triple_sec: 82,
            clan_days: 220,
            chief_title: '19本神话战斧',
            badges: ['百级女王'],
            is_public: true,
            updated_at: '2026-12-24T04:00:00Z'
          }
        ]);
      }
      if (url.includes('/rest/v1/alliance_daily_history')) {
        return makeJsonResponse([
          {
            day_date: '2026-12-20',
            clan_tag: '#2RUUUJ8JJ',
            clan_name: '梦回大唐',
            member_count: 49,
            total_donations: 120000,
            total_received: 118000,
            war_win_streak: 8,
            raid_medals: 1620,
            suspect_count: 1,
            snapshot: { avgTh: 18.4 }
          }
        ]);
      }
      return makeJsonResponse([]);
    },
    async () => {
      const bl = await fetchAllianceBlacklist(pubCfg);
      assert.equal(bl.length, 1);
      assert.equal(bl[0].tag, '#SPY001');
      assert.equal(bl[0].shared, true);
      assert.equal(bl[0].reporterClan, '梦回大唐');

      const wp = await fetchAllianceWarPlan('2ruuuj8jj', pubCfg);
      assert.equal(wp.clanTag, '#2RUUUJ8JJ');
      assert.equal(wp.plans.length, 1);
      assert.equal(wp.updatedByName, '长安副首领');

      const links = await fetchAllianceSharedLinks({ kind: 'layout', townHall: 19, limit: 30 }, pubCfg);
      assert.equal(links.length, 1);
      assert.equal(links[0].likesCount, 15);
      assert.equal(links[0].authorClan, '梦回大唐');

      const board = await fetchChiefHonorsBoard({ limit: 50 }, pubCfg);
      assert.equal(board.length, 1);
      assert.equal(board[0].overallPct, 91);
      assert.equal(board[0].fastestTripleSec, 82);

      const history = await fetchAllianceDailyHistory('#2RUUUJ8JJ', 30, pubCfg);
      assert.equal(history.length, 1);
      assert.equal(history[0].dayDate, '2026-12-20');
      assert.equal(history[0].raidMedals, 1620);
    }
  );

  assert.equal(calls.length, 5);
  for (const call of calls) {
    assert.equal(call.init.headers.apikey, 'sb_publishable_guest_key');
    assert.equal(call.init.headers.Authorization, undefined);
  }
  assert.match(calls[2].url, /kind=eq\.layout/);
  assert.match(calls[2].url, /town_hall=eq\.19/);
  assert.match(calls[2].url, /order=likes_count\.desc,created_at\.desc/);
  assert.match(calls[4].url, /order=day_date\.asc/);
});

test('Phase 2 Graceful Degradation: 404/401/PGRST205 or unconfigured returns empty/null without throwing', async () => {
  for (const status of [404, 401]) {
    await withMockFetch(
      async () => makeJsonResponse({ code: 'PGRST205', message: 'Could not find the table in schema cache' }, status),
      async () => {
        assert.deepEqual(await fetchAllianceBlacklist(TEST_CFG), []);
        assert.equal(await fetchAllianceWarPlan('#2RUUUJ8JJ', TEST_CFG), null);
        assert.deepEqual(await fetchAllianceSharedLinks({}, TEST_CFG), []);
        assert.deepEqual(await fetchChiefHonorsBoard({}, TEST_CFG), []);
        assert.deepEqual(await fetchAllianceDailyHistory('#2RUUUJ8JJ', 90, TEST_CFG), []);
        assert.deepEqual(await fetchMyAdminRole(TEST_SESSION, TEST_CFG), {
          isAdmin: false,
          isOwner: false,
          role: 'member',
          record: null
        });
        assert.deepEqual(await fetchMyLikedLinkIds(TEST_SESSION, TEST_CFG), []);
      }
    );
  }

  // 未配置云同步时同样静默降级
  const emptyCfg = { url: '', anonKey: '' };
  assert.deepEqual(await fetchAllianceBlacklist(emptyCfg), []);
  assert.equal(await fetchAllianceWarPlan('#2RUUUJ8JJ', emptyCfg), null);
  assert.deepEqual(await fetchAllianceSharedLinks({}, emptyCfg), []);
  assert.deepEqual(await fetchChiefHonorsBoard({}, emptyCfg), []);
  assert.deepEqual(await fetchAllianceDailyHistory('#2RUUUJ8JJ', 30, emptyCfg), []);
  assert.deepEqual(await fetchMyAdminRole(TEST_SESSION, emptyCfg), {
    isAdmin: false,
    isOwner: false,
    role: 'member',
    record: null
  });
  assert.deepEqual(await fetchMyLikedLinkIds(TEST_SESSION, emptyCfg), []);
});

// ============================================================================
// 9. Phase 2: 认证读写接口（管理员授权、全盟黑名单、排兵板、精选池点赞、荣誉榜）
// ============================================================================

test('Phase 2 Authenticated APIs: admins, blacklist, war plan, shared links, likes, and chief honors card', async () => {
  const calls = [];

  await withMockFetch(
    async (url, init) => {
      calls.push({ url, init });
      const method = init.method || 'GET';

      if (url.includes('/rest/v1/alliance_admins') && method === 'GET' && url.includes('user_id=eq.')) {
        return makeJsonResponse([
          { email: 'chief@example.com', user_id: 'uid-abc-123', role: 'owner', clan_tag: '#2RUUUJ8JJ', nickname: '总管理员', created_at: '2026-12-24T00:00:00Z' }
        ]);
      }
      if (url.includes('/rest/v1/alliance_admins') && method === 'GET') {
        return makeJsonResponse([
          { email: 'chief@example.com', user_id: 'uid-abc-123', role: 'owner', clan_tag: '#2RUUUJ8JJ', nickname: '总管理员' },
          { email: 'vice@example.com', user_id: 'uid-vice-456', role: 'admin', clan_tag: '#2RUUUJ8JJ', nickname: '副首领' }
        ]);
      }
      if (url.includes('/rest/v1/rpc/grant_alliance_admin') && method === 'POST') {
        const payload = JSON.parse(init.body);
        return makeJsonResponse(
          {
            email: payload.p_email,
            user_id: 'uid-new-789',
            role: 'admin',
            clan_tag: payload.p_clan_tag,
            nickname: payload.p_nickname
          },
          200
        );
      }
      if (url.includes('/rest/v1/alliance_admins?email=eq.') && method === 'DELETE') {
        return makeJsonResponse([{ email: 'newadmin@qq.com' }], 200);
      }
      if (url.includes('/rest/v1/alliance_blacklist?on_conflict=player_tag') && method === 'POST') {
        return makeJsonResponse([JSON.parse(init.body)], 201);
      }
      if (url.includes('/rest/v1/alliance_blacklist?player_tag=eq.') && method === 'DELETE') {
        return makeJsonResponse([{ player_tag: '#BAD99' }], 200);
      }
      if (url.includes('/rest/v1/alliance_war_plans?on_conflict=clan_tag') && method === 'POST') {
        return makeJsonResponse([JSON.parse(init.body)], 201);
      }
      if (url.includes('/rest/v1/alliance_shared_links') && method === 'POST') {
        return makeJsonResponse([{ ...JSON.parse(init.body), likes_count: 0, created_at: '2026-12-24T05:00:00Z' }], 201);
      }
      if (url.includes('/rest/v1/alliance_shared_links?id=eq.') && method === 'DELETE') {
        return makeJsonResponse([{ id: 'sh_deleted' }], 200);
      }
      if (url.includes('/rest/v1/alliance_link_likes') && method === 'GET') {
        return makeJsonResponse([{ link_id: 'sh_1' }, { link_id: 'sh_2' }]);
      }
      if (url.includes('/rest/v1/alliance_link_likes') && (method === 'POST' || method === 'DELETE')) {
        return makeJsonResponse(null, 204);
      }
      if (url.includes('/rest/v1/chief_honors_board') && method === 'GET' && url.includes('user_id=eq.')) {
        return makeJsonResponse([
          { user_id: 'uid-abc-123', player_tag: '#QCLJJRU08', nickname: '长安首领', overall_pct: 90, is_public: true }
        ]);
      }
      if (url.includes('/rest/v1/chief_honors_board?on_conflict=user_id') && method === 'POST') {
        return makeJsonResponse([JSON.parse(init.body)], 201);
      }
      if (url.includes('/rest/v1/chief_honors_board?user_id=eq.') && method === 'DELETE') {
        return makeJsonResponse(null, 204);
      }
      return makeJsonResponse([], 200);
    },
    async () => {
      const role = await fetchMyAdminRole(TEST_SESSION, TEST_CFG);
      assert.equal(role.isAdmin, true);
      assert.equal(role.isOwner, true);
      assert.equal(role.role, 'owner');

      const admins = await fetchAllianceAdmins(TEST_SESSION, TEST_CFG);
      assert.equal(admins.length, 2);

      const added = await addAllianceAdmin(
        TEST_SESSION,
        { email: 'NEWADMIN@QQ.COM', role: 'admin', clanTag: '2ruuuj8jj', nickname: '二盟副首领' },
        TEST_CFG
      );
      assert.equal(added.email, 'newadmin@qq.com');
      assert.equal(added.clanTag, '#2RUUUJ8JJ');

      const removed = await removeAllianceAdmin(TEST_SESSION, 'newadmin@qq.com', TEST_CFG);
      assert.deepEqual(removed, { ok: true, email: 'newadmin@qq.com' });

      const blSaved = await upsertAllianceBlacklistEntry(
        TEST_SESSION,
        { tag: 'bad99', name: '逃兵一号', category: '联赛弃赛', reason: '两轮未出刀', reporterName: '总管理员', reporterClan: '梦回大唐' },
        TEST_CFG
      );
      assert.equal(blSaved.tag, '#BAD99');
      assert.equal(blSaved.shared, true);

      const blDeleted = await deleteAllianceBlacklistEntry(TEST_SESSION, '#bad99', TEST_CFG);
      assert.deepEqual(blDeleted, { ok: true, tag: '#BAD99' });

      const planSaved = await saveAllianceWarPlan(
        TEST_SESSION,
        { clanTag: '2ruuuj8jj', clanName: '梦回大唐', plans: [{ pos: 1, note: '先打1号' }], updatedByName: '总管理员' },
        TEST_CFG
      );
      assert.equal(planSaved.clanTag, '#2RUUUJ8JJ');
      assert.equal(planSaved.plans.length, 1);

      const published = await publishAllianceSharedLink(
        TEST_SESSION,
        {
          kind: 'army',
          village: 'home',
          townHall: 19,
          title: '19本火球龙爵稳三配兵',
          url: 'https://link.clashofclans.com/cn?action=CopyArmy&army=123',
          note: '电靴清边+龙爵推进',
          authorName: '长安首领',
          authorClan: '梦回大唐',
          authorTag: 'qcljjru08'
        },
        TEST_CFG
      );
      assert.equal(published.kind, 'army');
      assert.equal(published.authorTag, '#QCLJJRU08');
      assert.ok(published.id.startsWith('sh_'));

      const delLink = await deleteAllianceSharedLink(TEST_SESSION, published.id, TEST_CFG);
      assert.deepEqual(delLink, { ok: true, id: published.id });

      const likedIds = await fetchMyLikedLinkIds(TEST_SESSION, TEST_CFG);
      assert.deepEqual(likedIds, ['sh_1', 'sh_2']);

      const likedRes = await toggleAllianceLinkLike(TEST_SESSION, 'sh_3', false, TEST_CFG);
      assert.deepEqual(likedRes, { linkId: 'sh_3', liked: true, delta: 1 });

      const unlikedRes = await toggleAllianceLinkLike(TEST_SESSION, 'sh_3', true, TEST_CFG);
      assert.deepEqual(unlikedRes, { linkId: 'sh_3', liked: false, delta: -1 });

      const card = await upsertMyChiefHonorCard(
        TEST_SESSION,
        {
          playerTag: 'qcljjru08',
          nickname: '长安首领',
          clanTag: '2ruuuj8jj',
          clanName: '梦回大唐',
          townHall: 19,
          overallPct: 90,
          heroSum: 450,
          readyEpics: 13,
          mythicCount: 1,
          unlockedBadges: 9,
          warStars: 1400,
          tripleRate: 74.2,
          fastestTripleSec: 86,
          clanDays: 200,
          chiefTitle: '19本铁血引擎',
          badges: ['百级女王']
        },
        TEST_CFG
      );
      assert.equal(card.playerTag, '#QCLJJRU08');
      assert.equal(card.overallPct, 90);
      assert.equal(card.fastestTripleSec, 86);

      const delCard = await deleteMyChiefHonorCard(TEST_SESSION, TEST_CFG);
      assert.deepEqual(delCard, { ok: true, userId: 'user-uuid-001' });
    }
  );

  // 所有认证请求必须携带 apikey 与 Bearer token
  for (const call of calls) {
    assert.equal(call.init.headers.apikey, TEST_CFG.anonKey);
    assert.equal(call.init.headers.Authorization, 'Bearer jwt_access_abc');
  }

  // 客户端输入校验
  await assert.rejects(
    () => publishAllianceSharedLink(TEST_SESSION, { title: '', url: 'https://link.clashofclans.com/a' }, TEST_CFG),
    /请填写分享标题/
  );
  await assert.rejects(
    () => publishAllianceSharedLink(TEST_SESSION, { title: '测试阵', url: 'javascript:alert(1)' }, TEST_CFG),
    /仅支持提交官方/
  );
  await assert.rejects(() => upsertMyChiefHonorCard(TEST_SESSION, { nickname: '无标签' }, TEST_CFG), /村庄标签/);
});

// ============================================================================
// 10. Phase 2: 纯辅助函数（mergeBlacklistWithAlliance & buildGrowthChartSeries）
// ============================================================================

test('mergeBlacklistWithAlliance: deduplicates by normalized #tag, prefers alliance shared=true, marks local shared=false', () => {
  const localList = [
    { id: 'loc_1', tag: 'spy001', name: '本地旧备注', category: '其他违规', updatedAt: '2026-12-20T00:00:00Z' },
    { id: 'loc_2', tag: '#LOCAL9', name: '本地私有黑名单', category: '不捐兵', updatedAt: '2026-12-24T01:00:00Z' }
  ];
  const allianceList = [
    {
      id: 'bl_SPY001',
      tag: '#SPY001',
      name: '全盟确认间谍',
      category: '间谍嫌疑',
      reporterClan: '梦回大唐',
      addedAt: '2026-12-23T00:00:00Z',
      shared: true
    },
    {
      id: 'bl_BAD2',
      tag: 'bad2',
      name: '联赛跑路',
      category: '联赛弃赛',
      addedAt: '2026-12-24T05:00:00Z',
      shared: true
    }
  ];

  const merged = mergeBlacklistWithAlliance(localList, allianceList);
  assert.equal(merged.length, 3);
  // 全盟共享条目排在前面且按时间降序
  assert.equal(merged[0].tag, '#BAD2');
  assert.equal(merged[0].shared, true);
  assert.equal(merged[1].tag, '#SPY001');
  assert.equal(merged[1].shared, true);
  assert.equal(merged[1].name, '全盟确认间谍');
  // 本地私有条目保留并标记 shared: false
  assert.equal(merged[2].tag, '#LOCAL9');
  assert.equal(merged[2].shared, false);
  // 原数组不被修改
  assert.equal(localList[0].shared, undefined);
});

test('buildGrowthChartSeries: filters by tag, deduplicates by day keeping latest, sorts ascending, supports 3 metrics', () => {
  const snaps = [
    { tag: '#QCLJJRU08', overallPct: 80, heroSum: 420, readyEpics: 10, at: '2026-12-20T08:00:00Z' },
    { tag: 'qcljjru08', overallPct: 84, heroSum: 432, readyEpics: 11, at: '2026-12-22T09:00:00Z' },
    // 同日较晚记录应覆盖早些时候的记录
    { tag: '#QCLJJRU08', overallPct: 86, heroSum: 438, readyEpics: 12, at: '2026-12-22T20:00:00Z' },
    { tag: '#OTHER999', overallPct: 50, heroSum: 200, readyEpics: 3, at: '2026-12-23T10:00:00Z' },
    { tag: '#QCLJJRU08', overallPct: 89, heroSum: 446, readyEpics: 13, at: '2026-12-24T12:00:00Z' }
  ];

  const pctSeries = buildGrowthChartSeries(snaps, 'qcljjru08', 'overallPct');
  assert.equal(pctSeries.metric, 'overallPct');
  assert.deepEqual(pctSeries.points, [
    { date: '2026-12-20', label: '12/20', value: 80 },
    { date: '2026-12-22', label: '12/22', value: 86 },
    { date: '2026-12-24', label: '12/24', value: 89 }
  ]);
  assert.equal(pctSeries.minVal, 80);
  assert.equal(pctSeries.maxVal, 89);
  assert.equal(pctSeries.latestVal, 89);
  assert.equal(pctSeries.deltaFromFirst, 9);

  const heroSeries = buildGrowthChartSeries(snaps, '#QCLJJRU08', 'heroSum');
  assert.equal(heroSeries.metric, 'heroSum');
  assert.equal(heroSeries.latestVal, 446);
  assert.equal(heroSeries.deltaFromFirst, 26);

  const epicSeries = buildGrowthChartSeries(snaps, '#QCLJJRU08', 'readyEpics');
  assert.equal(epicSeries.metric, 'readyEpics');
  assert.equal(epicSeries.minVal, 10);
  assert.equal(epicSeries.maxVal, 13);
  assert.equal(epicSeries.deltaFromFirst, 3);

  // 空快照或无匹配标签安全返回零值
  const emptySeries = buildGrowthChartSeries(snaps, '#NO_MATCH', 'overallPct');
  assert.deepEqual(emptySeries, {
    metric: 'overallPct',
    points: [],
    minVal: 0,
    maxVal: 0,
    latestVal: 0,
    deltaFromFirst: 0
  });
});

// ============================================================================
// 11. Phase 2 SQL 建表与 RLS 安全加固校验 + 关键边界回归
// ============================================================================

test('Deliverables: docs/supabase-phase2-alliance.sql enforces uid-bound admins, owner protection, column-level likes grants, atomic trigger, and range checks', () => {
  const sql = fs.readFileSync(path.join(ROOT_DIR, 'docs/supabase-phase2-alliance.sql'), 'utf8');

  assert.match(sql, /grant usage on schema public to anon,\s*authenticated/i);

  const requiredTables = [
    'alliance_admins',
    'alliance_blacklist',
    'alliance_war_plans',
    'alliance_shared_links',
    'alliance_link_likes',
    'chief_honors_board',
    'alliance_daily_history'
  ];
  for (const tbl of requiredTables) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${tbl}`, 'i'), `缺少建表语句: ${tbl}`);
    assert.match(sql, new RegExp(`alter table public\\.${tbl} enable row level security`, 'i'), `缺少 RLS 开关: ${tbl}`);
  }

  // C1: 管理员认证绑定 auth.uid() 而非纯 email；通过受控 RPC 仅授权 auth.users 已注册账号 + owner 种子强校验 + UUID 冲突防护
  assert.match(sql, /user_id uuid unique references auth\.users\(id\)/i);
  assert.match(sql, /from auth\.users u\s+where lower\(u\.email\)/i);
  assert.match(sql, /未在 auth\.users 中找到初始超级管理员账号/);
  assert.match(sql, /a\.user_id = v_uid[\s\S]*?a\.email <> v_email/i);
  assert.match(sql, /create or replace function public\.is_alliance_admin\(\)[\s\S]*?user_id = auth\.uid\(\)/i);
  assert.match(sql, /create or replace function public\.is_alliance_owner\(\)[\s\S]*?user_id = auth\.uid\(\)[\s\S]*?role = 'owner'/i);
  assert.match(sql, /create or replace function public\.grant_alliance_admin\([\s\S]*?security definer/i);
  assert.match(sql, /grant execute on function public\.grant_alliance_admin\(text,\s*text,\s*text\) to authenticated/i);

  // I3: 禁止删除或降级 owner
  assert.match(sql, /alliance_admins_delete_owner[\s\S]*?role <> 'owner'/i);
  assert.match(sql, /alliance_admins_update_owner[\s\S]*?role <> 'owner'/i);

  // I1 + I2: alliance_shared_links 列级授权（排除 likes_count）+ 原子增减触发器
  assert.match(sql, /grant insert \(id,\s*kind,\s*village,\s*town_hall,\s*title,\s*url,\s*note,\s*author_name,\s*author_clan,\s*author_tag,\s*user_id\)\s+on public\.alliance_shared_links to authenticated/i);
  assert.doesNotMatch(sql, /grant insert \(.*likes_count.*\) on public\.alliance_shared_links/i);
  assert.match(sql, /set likes_count = likes_count \+ 1/i);
  assert.match(sql, /set likes_count = greatest\(0,\s*likes_count - 1\)/i);
  assert.match(sql, /create trigger trg_sync_alliance_link_likes_count/i);

  // M3 + I9: 官方链接域名约束与荣誉榜数值范围 CHECK
  assert.match(sql, /url ~\* '\^https:\/\/link\\\.clashofclans\\\.com\/'/i);
  assert.match(sql, /overall_pct int not null default 0 check \(overall_pct between 0 and 100\)/i);
  assert.match(sql, /using\s*\(is_public\s*=\s*true\)/i);
});

test('Security & Edge Regressions: self-owner guard, official link filter, 0-row delete error, snapshot prefix dedupe, own honor card & chart NaN safety', async () => {
  // I3: 前端禁止将当前 owner 自己降级为副首领
  await assert.rejects(
    () => addAllianceAdmin(TEST_SESSION, { email: 'chief@example.com', nickname: '自己' }, TEST_CFG),
    /不可降级或覆盖当前超级管理员账号/
  );

  // M3: publishAllianceSharedLink 仅允许官方 https://link.clashofclans.com/ 链接
  assert.equal(isOfficialClashShareUrl('https://link.clashofclans.com/cn?action=OpenLayout&id=TH19'), true);
  assert.equal(isOfficialClashShareUrl('javascript:alert(1)'), false);
  assert.equal(isOfficialClashShareUrl('https://link.clashofclans.com.evil.com/x'), false);
  assert.equal(isOfficialClashShareUrl('https://link.clashofclans.com@evil.com/x'), false);
  await assert.rejects(
    () =>
      publishAllianceSharedLink(
        TEST_SESSION,
        { title: '钓鱼阵型', url: 'https://evil.example.com/layout' },
        TEST_CFG
      ),
    /仅支持提交官方/
  );

  // I10: RLS 静默过滤导致删除 0 行时必须报错而非假装成功
  await withMockFetch(
    async () => makeJsonResponse([], 200),
    async () => {
      await assert.rejects(() => removeAllianceAdmin(TEST_SESSION, 'vice@example.com', TEST_CFG), /撤销未生效/);
      await assert.rejects(() => deleteAllianceBlacklistEntry(TEST_SESSION, '#BAD99', TEST_CFG), /移除未生效/);
      await assert.rejects(() => deleteAllianceSharedLink(TEST_SESSION, 'sh_999', TEST_CFG), /删除未生效/);
    }
  );

  // I7: 带 userId 前缀的云端快照拉回与本地合并时必须还原业务 ID 并按 tag+日期去重
  const cloudSnaps = await withMockFetch(
    async () =>
      makeJsonResponse([
        {
          id: 'uid-abc-123_snap_QCL_2026-12-24',
          player_tag: '#QCLJJRU08',
          town_hall: 19,
          hero_sum: 450,
          ready_epics: 12,
          overall_pct: 88,
          captured_at: '2026-12-24T05:00:00Z',
          snapshot: { id: 'snap_QCL_2026-12-24', tag: '#QCLJJRU08', th: 19, heroSum: 450, readyEpics: 12, overallPct: 88, at: '2026-12-24T05:00:00Z' }
        }
      ]),
    () => fetchGrowthSnapshots(TEST_SESSION, '#QCLJJRU08', TEST_CFG)
  );
  assert.equal(cloudSnaps[0].id, 'snap_QCL_2026-12-24');

  const merged = mergeLocalAndCloudState(
    {
      growthSnapshots: [
        { id: 'snap_QCL_2026-12-24', tag: '#QCLJJRU08', overallPct: 86, at: '2026-12-24T01:00:00Z' }
      ]
    },
    {
      growthSnapshots: [
        { id: 'uid-abc-123_snap_QCL_2026-12-24', tag: '#QCLJJRU08', overallPct: 88, at: '2026-12-24T05:00:00Z' }
      ]
    }
  );
  assert.equal(merged.growthSnapshots.length, 1);
  assert.equal(merged.growthSnapshots[0].overallPct, 88);
  assert.equal(merged.growthSnapshots[0].id, 'snap_QCL_2026-12-24');

  // I8: fetchMyChiefHonorCard 独立按 user_id 查询本人名片（不受榜单 top N 截断影响）
  const myCard = await withMockFetch(
    async (url) => {
      assert.match(url, /chief_honors_board\?.*user_id=eq\.user-uuid-001/);
      return makeJsonResponse([
        { user_id: 'user-uuid-001', player_tag: '#QCLJJRU08', nickname: '长安首领', overall_pct: 61, is_public: true }
      ]);
    },
    () => fetchMyChiefHonorCard(TEST_SESSION, TEST_CFG)
  );
  assert.equal(myCard.userId, 'user-uuid-001');
  assert.equal(myCard.overallPct, 61);

  // M4: buildGrowthChartSeries 免疫负数、Infinity 与 NaN
  const safeSeries = buildGrowthChartSeries(
    [
      { tag: '#QCLJJRU08', overallPct: -20, at: '2026-12-20T00:00:00Z' },
      { tag: '#QCLJJRU08', overallPct: Number.POSITIVE_INFINITY, at: '2026-12-21T00:00:00Z' },
      { tag: '#QCLJJRU08', overallPct: 150, at: '2026-12-22T00:00:00Z' }
    ],
    '#QCLJJRU08',
    'overallPct'
  );
  assert.equal(safeSeries.points.length, 2);
  assert.equal(safeSeries.points[0].value, 0);
  assert.equal(safeSeries.points[1].value, 100);

  // I6/7: propagateAuthError=true 时，JWT 失效 401 必须透传给刷新重试机制，而 PGRST205 缺表仍静默降级
  await withMockFetch(
    async () => makeJsonResponse({ message: 'JWT expired' }, 401),
    async () => {
      await assert.rejects(
        () => fetchMyAdminRole(TEST_SESSION, TEST_CFG, { propagateAuthError: true }),
        (err) => err.status === 401
      );
      await assert.rejects(
        () => fetchMyLikedLinkIds(TEST_SESSION, TEST_CFG, { propagateAuthError: true }),
        (err) => err.status === 401
      );
      await assert.rejects(
        () => fetchMyChiefHonorCard(TEST_SESSION, TEST_CFG, { propagateAuthError: true }),
        (err) => err.status === 401
      );
    }
  );
  await withMockFetch(
    async () => makeJsonResponse({ code: 'PGRST205', message: 'Could not find the table' }, 404),
    async () => {
      const role = await fetchMyAdminRole(TEST_SESSION, TEST_CFG, { propagateAuthError: true });
      assert.equal(role.isAdmin, false);
      assert.deepEqual(await fetchMyLikedLinkIds(TEST_SESSION, TEST_CFG, { propagateAuthError: true }), []);
      assert.equal(await fetchMyChiefHonorCard(TEST_SESSION, TEST_CFG, { propagateAuthError: true }), null);
    }
  );
});

test('mergeLocalAndCloudState: merges honorsCacheByTag by normalized tag, newer fetchedAt, sanitizes and caps at 5 tags', () => {
  const makeEntry = (tag, fetchedAt, totalAttacks, totalTriples) => ({
    fetchedAt,
    highlights: {
      playerTag: tag,
      totalAttacks,
      totalTriples,
      tripleRate: totalAttacks ? Math.round((totalTriples / totalAttacks) * 1000) / 10 : 0,
      maxTripleStreak: 4,
      fastestTripleSec: 92,
      fastestTripleTarget: 'Enemy',
      currentClanTag: '#2U90Y9R29',
      currentClanName: '云之巅',
      currentClanJoinDate: '2025-01-01',
      currentClanDays: 300,
      bestLegendTrophies: 5700,
      bestLegendRank: 18000,
      warStars: 1800,
      autoMilestones: [{ id: 'ms_1', title: '4连三', detail: '稳健输出', tone: 'gold' }]
    }
  });

  const localState = {
    honorsCacheByTag: {
      qcljjru08: makeEntry('#QCLJJRU08', 1735000005000, 50, 38),
      '#ALT1': makeEntry('#ALT1', 1735000002000, 10, 6),
      '#ALT2': makeEntry('#ALT2', 1735000001000, 12, 8),
      '#INVALID_EMPTY': { fetchedAt: 0, highlights: null }
    }
  };
  const cloudState = {
    honorsCacheByTag: {
      '#QCLJJRU08': makeEntry('#QCLJJRU08', 1735000003000, 40, 28), // 旧于本地，本地胜出
      '#ALT1': makeEntry('#ALT1', 1735000009000, 20, 15), // 新于本地，云端胜出
      '#ALT3': makeEntry('#ALT3', 1735000008000, 15, 11),
      '#ALT4': makeEntry('#ALT4', 1735000007000, 18, 12),
      '#ALT5': makeEntry('#ALT5', 1735000006000, 22, 16)
    }
  };

  const merged = mergeLocalAndCloudState(localState, cloudState);
  const tags = Object.keys(merged.honorsCacheByTag);
  // 合并后共 6 个有效标签，按 fetchedAt 降序裁剪为 5 个（最旧的 #ALT2 被淘汰）
  assert.equal(tags.length, 5);
  assert.equal(merged.honorsCacheByTag['#ALT2'], undefined);
  assert.equal(merged.honorsCacheByTag['#INVALID_EMPTY'], undefined);
  // #QCLJJRU08 本地较新胜出（50 刀）
  assert.equal(merged.honorsCacheByTag['#QCLJJRU08'].highlights.totalAttacks, 50);
  // #ALT1 云端较新胜出（20 刀）
  assert.equal(merged.honorsCacheByTag['#ALT1'].highlights.totalAttacks, 20);
  assert.equal(merged.honorsCacheByTag['#ALT1'].highlights.autoMilestones.length, 1);

  // 空云端首次登录时 100% 保留本地生涯高光
  const mergedEmpty = mergeLocalAndCloudState(localState, {});
  assert.equal(mergedEmpty.honorsCacheByTag['#QCLJJRU08'].highlights.totalTriples, 38);

  // I-2 + Minor #4/#5/#6 回归：
  // 1) 完整缓存永远击败时间戳更新的 partial 残缺缓存
  const nowMs = 1798200000000;
  const partialMerged = mergeHonorsCacheByTag(
    { '#QCLJJRU08': { ...makeEntry('#QCLJJRU08', nowMs - 1000, 10, 5), partial: true } },
    { '#QCLJJRU08': makeEntry('#QCLJJRU08', nowMs - 60000, 50, 38) },
    5,
    nowMs
  );
  assert.equal(partialMerged['#QCLJJRU08'].partial, undefined);
  assert.equal(partialMerged['#QCLJJRU08'].highlights.totalAttacks, 50);

  // 2) dropPartial=true 过滤残缺条目不推送云端
  const cleanForPush = sanitizeHonorsCacheByTag(
    {
      '#P1': { ...makeEntry('#P1', nowMs - 1000, 5, 2), partial: true },
      '#P2': makeEntry('#P2', nowMs - 2000, 20, 15)
    },
    { limit: 5, nowMs, dropPartial: true }
  );
  assert.equal(cleanForPush['#P1'], undefined);
  assert.equal(cleanForPush['#P2'].highlights.totalAttacks, 20);

  // 3) 未来时间戳钳到 nowMs；0 值 fastestTripleSec / bestLegendRank 置 null 而非 1；ISO/秒级时间戳兼容；非法输入免疫
  const dirty = sanitizeHonorsCacheByTag(
    {
      '#FUTURE': {
        fetchedAt: nowMs + 86400000, // 未来 1 天
        highlights: {
          playerTag: '#FUTURE',
          totalAttacks: 10,
          totalTriples: 8,
          tripleRate: 80,
          fastestTripleSec: 0,
          bestLegendRank: 0,
          autoMilestones: [
            { id: 'm1', title: '' },
            { id: 'm2', title: '有效1' },
            { id: 'm3', title: '有效2' },
            { id: 'm4', title: '有效3' },
            { id: 'm5', title: '有效4' },
            { id: 'm6', title: '有效5' },
            { id: 'm7', title: '有效6' },
            { id: 'm8', title: '超限第7条' }
          ]
        }
      },
      '#ISO': {
        fetchedAt: '2026-12-25T01:00:00Z',
        highlights: { playerTag: '#ISO', totalAttacks: 6, totalTriples: 4, tripleRate: 66.7 }
      },
      '#SEC': {
        fetchedAt: Math.floor((nowMs - 5000) / 1000),
        highlights: { playerTag: '#SEC', totalAttacks: 4, totalTriples: 3, tripleRate: 75 }
      }
    },
    { limit: 5, nowMs }
  );
  assert.equal(dirty['#FUTURE'].fetchedAt, nowMs);
  assert.equal(dirty['#FUTURE'].highlights.fastestTripleSec, null);
  assert.equal(dirty['#FUTURE'].highlights.bestLegendRank, null);
  assert.equal(dirty['#FUTURE'].highlights.autoMilestones.length, 5); // 前6条里过滤掉空标题 m1 后剩5条
  assert.equal(dirty['#ISO'].fetchedAt, Date.parse('2026-12-25T01:00:00Z'));
  assert.equal(dirty['#SEC'].fetchedAt, Math.floor((nowMs - 5000) / 1000) * 1000);
  assert.deepEqual(sanitizeHonorsCacheByTag(null), {});
  assert.deepEqual(sanitizeHonorsCacheByTag(['bad']), {});
  assert.deepEqual(sanitizeHonorsCacheByTag('bad'), {});

  // 4) 同一时间戳冲突本地胜出
  const tieMerged = mergeHonorsCacheByTag(
    { '#TIE': makeEntry('#TIE', nowMs - 1000, 33, 25) },
    { '#TIE': makeEntry('#TIE', nowMs - 1000, 22, 11) },
    5,
    nowMs
  );
  assert.equal(tieMerged['#TIE'].highlights.totalAttacks, 33);
});
