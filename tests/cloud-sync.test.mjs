import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CLOUD_SYNC_CONFIG,
  isCloudSyncConfigured,
  translateCloudError,
  signUpWithEmailPassword,
  signInWithEmailPassword,
  refreshCloudSession,
  signOutCloud,
  pullCloudProfile,
  pushCloudProfile,
  pushGrowthSnapshot,
  fetchGrowthSnapshots,
  mergeLocalAndCloudState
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
      if (url.includes('/rest/v1/user_profiles?select=*')) {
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
      if (url.includes('/rest/v1/village_snapshots?select=*')) {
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
    'https://demo-coc.supabase.co/rest/v1/user_profiles?select=*&user_id=eq.user-uuid-001&limit=1'
  );
  assert.equal(calls[0].init.headers.Authorization, 'Bearer jwt_access_abc');

  assert.equal(calls[1].url, 'https://demo-coc.supabase.co/rest/v1/user_profiles?on_conflict=user_id');
  assert.equal(calls[1].init.headers.Prefer, 'resolution=merge-duplicates,return=representation');

  assert.equal(
    calls[3].url,
    'https://demo-coc.supabase.co/rest/v1/village_snapshots?select=*&player_tag=eq.%23QCLJJRU08&order=captured_at.desc&limit=60'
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
  const forbiddenTokens = ['SUPABASE_URL', 'supabase-setup.sql', 'COC_API_TOKEN', 'Secrets'];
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
