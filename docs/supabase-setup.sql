-- ============================================================================
-- 部落冲突首领助手 · 0 元 Supabase 云同步数据库与行级安全（RLS）初始化脚本
-- 说明：在 Supabase 控制台左侧 SQL Editor 中整段粘贴并点击 Run 即可（支持重复执行）
-- ============================================================================

-- 1. 用户云端档案表（保存村庄画像、收藏、私藏链接、黑名单、自定义高光手账等 JSON 载荷）
create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. 村庄成长历史快照表（按天 / 按导入节点记录大本、六王总级、成型史诗与综合满本率）
create table if not exists public.village_snapshots (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  player_tag text not null,
  town_hall int,
  hero_sum int,
  ready_epics int,
  overall_pct int,
  snapshot jsonb not null default '{}'::jsonb,
  captured_at timestamptz not null default now()
);

create index if not exists idx_village_snapshots_user_captured
  on public.village_snapshots (user_id, captured_at desc);

create index if not exists idx_village_snapshots_user_tag_captured
  on public.village_snapshots (user_id, player_tag, captured_at desc);

-- 3. 自动维护 updated_at 时间戳触发器
create or replace function public.touch_user_profiles_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_profiles_updated_at on public.user_profiles;
create trigger trg_user_profiles_updated_at
  before update on public.user_profiles
  for each row
  execute function public.touch_user_profiles_updated_at();

-- 4. 授予已登录用户（authenticated）表操作权限，并强制开启行级安全（RLS）
grant select, insert, update, delete on public.user_profiles to authenticated;
grant select, insert, update, delete on public.village_snapshots to authenticated;

alter table public.user_profiles enable row level security;
alter table public.village_snapshots enable row level security;

-- 5. public.user_profiles 严格策略（auth.uid() = user_id）
drop policy if exists "user_profiles_select_own" on public.user_profiles;
create policy "user_profiles_select_own"
  on public.user_profiles
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "user_profiles_insert_own" on public.user_profiles;
create policy "user_profiles_insert_own"
  on public.user_profiles
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "user_profiles_update_own" on public.user_profiles;
create policy "user_profiles_update_own"
  on public.user_profiles
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "user_profiles_delete_own" on public.user_profiles;
create policy "user_profiles_delete_own"
  on public.user_profiles
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 6. public.village_snapshots 严格策略（auth.uid() = user_id）
drop policy if exists "village_snapshots_select_own" on public.village_snapshots;
create policy "village_snapshots_select_own"
  on public.village_snapshots
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "village_snapshots_insert_own" on public.village_snapshots;
create policy "village_snapshots_insert_own"
  on public.village_snapshots
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "village_snapshots_update_own" on public.village_snapshots;
create policy "village_snapshots_update_own"
  on public.village_snapshots
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "village_snapshots_delete_own" on public.village_snapshots;
create policy "village_snapshots_delete_own"
  on public.village_snapshots
  for delete
  to authenticated
  using (auth.uid() = user_id);
