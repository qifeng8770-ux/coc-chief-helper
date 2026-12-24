-- ============================================================================
-- 部落冲突首领助手 · Phase 2 全盟协同 + 社交留存数据库与行级安全（RLS）脚本
-- 说明：在 Supabase 控制台左侧 SQL Editor 中整段粘贴并点击 Run 即可（100% 幂等，支持重复执行）
-- ============================================================================

-- 0. 确保 anon 与 authenticated 角色拥有 public schema 使用权限
grant usage on schema public to anon, authenticated;

-- 通用 updated_at 自动刷新触发器函数
create or replace function public.touch_phase2_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 1. 首领 / 副首领管理员白名单（public.alliance_admins）
--    强制绑定 auth.users.id（auth.uid()），彻底消除关闭邮箱验证时的抢注提权风险
-- ============================================================================
create table if not exists public.alliance_admins (
  email text primary key check (email = lower(btrim(email)) and email <> ''),
  user_id uuid unique references auth.users(id) on delete cascade,
  role text not null default 'admin' check (role in ('owner', 'admin')),
  clan_tag text default '',
  nickname text default '',
  created_at timestamptz not null default now()
);

-- 兼容已建旧表幂等补齐 user_id 列
alter table public.alliance_admins
  add column if not exists user_id uuid unique references auth.users(id) on delete cascade;

-- 预置初始超级管理员：仅绑定 auth.users 中已注册账号的真实 user_id，不预授权未注册邮箱
insert into public.alliance_admins (email, user_id, role, nickname)
select lower(u.email), u.id, 'owner', '总管理员'
from auth.users u
where lower(u.email) = '479809585@qq.com'
order by u.created_at asc
limit 1
on conflict (email) do update
  set user_id = coalesce(public.alliance_admins.user_id, excluded.user_id),
      role = 'owner';

-- 强校验：防止初始超级管理员尚未注册导致脚本静默成功却无 owner
do $$
begin
  if not exists (
    select 1
    from public.alliance_admins
    where role = 'owner'
      and user_id is not null
  ) then
    raise exception '未在 auth.users 中找到初始超级管理员账号，请先使用超级管理员邮箱在前端完成注册登录一次后再执行本 SQL';
  end if;
end;
$$;

-- 辅助安全函数（仅认 auth.uid() 绑定记录；security definer 避免 RLS 自引用递归）
create or replace function public.is_alliance_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.alliance_admins
    where user_id is not null
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_alliance_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.alliance_admins
    where user_id is not null
      and user_id = auth.uid()
      and role = 'owner'
  );
$$;

-- 受控副首领授权函数：校验调用者为 owner、目标邮箱已在 auth.users 注册、且禁止覆盖/降级 owner
create or replace function public.grant_alliance_admin(
  p_email text,
  p_nickname text default '',
  p_clan_tag text default ''
)
returns public.alliance_admins
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text;
  v_uid uuid;
  v_clan_tag text;
  v_nickname text;
  v_result public.alliance_admins;
begin
  if not public.is_alliance_owner() then
    raise exception '仅超级管理员可授权副首领' using errcode = '42501';
  end if;

  v_email := lower(btrim(coalesce(p_email, '')));
  if v_email = '' or position('@' in v_email) <= 1 then
    raise exception '邮箱格式不正确，请检查后重新输入';
  end if;

  select u.id
    into v_uid
  from auth.users u
  where lower(u.email) = v_email
  order by u.created_at asc
  limit 1;

  if v_uid is null then
    raise exception '该邮箱尚未注册云端账号，请先让对方注册登录一次后再授权';
  end if;

  if exists (
    select 1
    from public.alliance_admins a
    where (a.email = v_email or a.user_id = v_uid)
      and a.role = 'owner'
  ) then
    raise exception '不可降级或覆盖超级管理员账号';
  end if;

  if exists (
    select 1
    from public.alliance_admins a
    where a.user_id = v_uid
      and a.email <> v_email
  ) then
    raise exception '该用户已通过其他邮箱在管理员列表中绑定，请先撤销旧邮箱记录后再重新授权';
  end if;

  v_nickname := left(btrim(coalesce(p_nickname, '')), 40);
  v_clan_tag := upper(regexp_replace(coalesce(p_clan_tag, ''), '[^0-9A-Za-z]', '', 'g'));
  if v_clan_tag <> '' then
    v_clan_tag := '#' || left(v_clan_tag, 16);
  end if;

  insert into public.alliance_admins (email, user_id, role, clan_tag, nickname)
  values (v_email, v_uid, 'admin', v_clan_tag, v_nickname)
  on conflict (email) do update
    set user_id = excluded.user_id,
        clan_tag = excluded.clan_tag,
        nickname = excluded.nickname
    where public.alliance_admins.role <> 'owner'
  returning * into v_result;

  if v_result.email is null then
    raise exception '不可降级或覆盖超级管理员账号';
  end if;

  return v_result;
end;
$$;

revoke execute on function public.is_alliance_admin() from public;
revoke execute on function public.is_alliance_owner() from public;
revoke execute on function public.grant_alliance_admin(text, text, text) from public, anon;

grant execute on function public.is_alliance_admin() to anon, authenticated;
grant execute on function public.is_alliance_owner() to anon, authenticated;
grant execute on function public.grant_alliance_admin(text, text, text) to authenticated;

revoke select, insert, update, delete on public.alliance_admins from anon, authenticated;
grant select, delete on public.alliance_admins to authenticated;

alter table public.alliance_admins enable row level security;

drop policy if exists "alliance_admins_select_self_or_admin" on public.alliance_admins;
create policy "alliance_admins_select_self_or_admin"
  on public.alliance_admins
  for select
  to authenticated
  using (
    public.is_alliance_admin()
    or user_id = auth.uid()
  );

drop policy if exists "alliance_admins_insert_owner" on public.alliance_admins;
create policy "alliance_admins_insert_owner"
  on public.alliance_admins
  for insert
  to authenticated
  with check (
    public.is_alliance_owner()
    and user_id is not null
    and role = 'admin'
  );

drop policy if exists "alliance_admins_update_owner" on public.alliance_admins;
create policy "alliance_admins_update_owner"
  on public.alliance_admins
  for update
  to authenticated
  using (
    public.is_alliance_owner()
    and role <> 'owner'
  )
  with check (
    public.is_alliance_owner()
    and user_id is not null
    and role = 'admin'
  );

drop policy if exists "alliance_admins_delete_owner" on public.alliance_admins;
create policy "alliance_admins_delete_owner"
  on public.alliance_admins
  for delete
  to authenticated
  using (
    public.is_alliance_owner()
    and role <> 'owner'
  );

-- ============================================================================
-- 2. 13 盟全员共享黑名单（public.alliance_blacklist）
-- ============================================================================
create table if not exists public.alliance_blacklist (
  id text primary key,
  player_tag text not null unique,
  player_name text not null,
  category text not null default '其他违规',
  reason text not null default '',
  reporter_name text default '',
  reporter_clan text default '',
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_alliance_blacklist_updated
  on public.alliance_blacklist (updated_at desc);

drop trigger if exists trg_alliance_blacklist_updated_at on public.alliance_blacklist;
create trigger trg_alliance_blacklist_updated_at
  before update on public.alliance_blacklist
  for each row
  execute function public.touch_phase2_updated_at();

grant select on public.alliance_blacklist to anon, authenticated;
grant insert, update, delete on public.alliance_blacklist to authenticated;

alter table public.alliance_blacklist enable row level security;

drop policy if exists "alliance_blacklist_select_public" on public.alliance_blacklist;
create policy "alliance_blacklist_select_public"
  on public.alliance_blacklist
  for select
  to anon, authenticated
  using (true);

drop policy if exists "alliance_blacklist_insert_admin" on public.alliance_blacklist;
create policy "alliance_blacklist_insert_admin"
  on public.alliance_blacklist
  for insert
  to authenticated
  with check (public.is_alliance_admin());

drop policy if exists "alliance_blacklist_update_admin" on public.alliance_blacklist;
create policy "alliance_blacklist_update_admin"
  on public.alliance_blacklist
  for update
  to authenticated
  using (public.is_alliance_admin())
  with check (public.is_alliance_admin());

drop policy if exists "alliance_blacklist_delete_admin" on public.alliance_blacklist;
create policy "alliance_blacklist_delete_admin"
  on public.alliance_blacklist
  for delete
  to authenticated
  using (public.is_alliance_admin());

-- ============================================================================
-- 3. 13 盟在线协同出刀排兵板（public.alliance_war_plans）
-- ============================================================================
create table if not exists public.alliance_war_plans (
  clan_tag text primary key,
  clan_name text default '',
  plans jsonb not null default '[]'::jsonb,
  updated_by_name text default '',
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_alliance_war_plans_updated_at on public.alliance_war_plans;
create trigger trg_alliance_war_plans_updated_at
  before update on public.alliance_war_plans
  for each row
  execute function public.touch_phase2_updated_at();

grant select on public.alliance_war_plans to anon, authenticated;
grant insert, update, delete on public.alliance_war_plans to authenticated;

alter table public.alliance_war_plans enable row level security;

drop policy if exists "alliance_war_plans_select_public" on public.alliance_war_plans;
create policy "alliance_war_plans_select_public"
  on public.alliance_war_plans
  for select
  to anon, authenticated
  using (true);

drop policy if exists "alliance_war_plans_insert_admin" on public.alliance_war_plans;
create policy "alliance_war_plans_insert_admin"
  on public.alliance_war_plans
  for insert
  to authenticated
  with check (public.is_alliance_admin());

drop policy if exists "alliance_war_plans_update_admin" on public.alliance_war_plans;
create policy "alliance_war_plans_update_admin"
  on public.alliance_war_plans
  for update
  to authenticated
  using (public.is_alliance_admin())
  with check (public.is_alliance_admin());

drop policy if exists "alliance_war_plans_delete_admin" on public.alliance_war_plans;
create policy "alliance_war_plans_delete_admin"
  on public.alliance_war_plans
  for delete
  to authenticated
  using (public.is_alliance_admin());

-- ============================================================================
-- 4. 兄弟盟精选阵型 & 配兵共享池 + 防刷赞原子点赞表
-- ============================================================================
create table if not exists public.alliance_shared_links (
  id text primary key,
  kind text not null check (kind in ('layout', 'army')),
  village text not null default 'home',
  town_hall int not null default 19 check (town_hall between 1 and 25),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  url text not null check (char_length(url) <= 1024 and url ~* '^https://link\.clashofclans\.com/'),
  note text not null default '' check (char_length(note) <= 240),
  author_name text not null check (char_length(btrim(author_name)) between 1 and 40),
  author_clan text default '',
  author_tag text default '',
  user_id uuid not null references auth.users(id) on delete cascade,
  likes_count int not null default 0 check (likes_count >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_alliance_shared_links_rank
  on public.alliance_shared_links (kind, likes_count desc, created_at desc);

create table if not exists public.alliance_link_likes (
  link_id text not null references public.alliance_shared_links(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (link_id, user_id)
);

create index if not exists idx_alliance_link_likes_user
  on public.alliance_link_likes (user_id);

-- 原子增减维护 likes_count 的 security definer 触发器（避免并发重算丢失增量）
create or replace function public.sync_alliance_link_likes_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if (tg_op = 'INSERT') then
    update public.alliance_shared_links
    set likes_count = likes_count + 1
    where id = new.link_id;
    return new;
  elsif (tg_op = 'DELETE') then
    update public.alliance_shared_links
    set likes_count = greatest(0, likes_count - 1)
    where id = old.link_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_sync_alliance_link_likes_count on public.alliance_link_likes;
create trigger trg_sync_alliance_link_likes_count
  after insert or delete on public.alliance_link_likes
  for each row
  execute function public.sync_alliance_link_likes_count();

-- 列级授权：禁止客户端直接写入或篡改 likes_count / created_at
revoke insert, update, delete on public.alliance_shared_links from anon, authenticated;
grant select on public.alliance_shared_links to anon, authenticated;
grant insert (id, kind, village, town_hall, title, url, note, author_name, author_clan, author_tag, user_id)
  on public.alliance_shared_links to authenticated;
grant update (kind, village, town_hall, title, url, note, author_name, author_clan, author_tag)
  on public.alliance_shared_links to authenticated;
grant delete on public.alliance_shared_links to authenticated;

revoke select, insert, update, delete on public.alliance_link_likes from anon, authenticated;
grant select, insert, delete on public.alliance_link_likes to authenticated;

alter table public.alliance_shared_links enable row level security;
alter table public.alliance_link_likes enable row level security;

drop policy if exists "alliance_shared_links_select_public" on public.alliance_shared_links;
create policy "alliance_shared_links_select_public"
  on public.alliance_shared_links
  for select
  to anon, authenticated
  using (true);

drop policy if exists "alliance_shared_links_insert_own" on public.alliance_shared_links;
create policy "alliance_shared_links_insert_own"
  on public.alliance_shared_links
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "alliance_shared_links_update_author_or_admin" on public.alliance_shared_links;
create policy "alliance_shared_links_update_author_or_admin"
  on public.alliance_shared_links
  for update
  to authenticated
  using (auth.uid() = user_id or public.is_alliance_admin())
  with check (auth.uid() = user_id or public.is_alliance_admin());

drop policy if exists "alliance_shared_links_delete_author_or_admin" on public.alliance_shared_links;
create policy "alliance_shared_links_delete_author_or_admin"
  on public.alliance_shared_links
  for delete
  to authenticated
  using (auth.uid() = user_id or public.is_alliance_admin());

drop policy if exists "alliance_link_likes_select_own" on public.alliance_link_likes;
create policy "alliance_link_likes_select_own"
  on public.alliance_link_likes
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "alliance_link_likes_insert_own" on public.alliance_link_likes;
create policy "alliance_link_likes_insert_own"
  on public.alliance_link_likes
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "alliance_link_likes_delete_own" on public.alliance_link_likes;
create policy "alliance_link_likes_delete_own"
  on public.alliance_link_likes
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 5. 13 盟首领荣誉排行榜（自愿公开名片，public.chief_honors_board）
-- ============================================================================
create table if not exists public.chief_honors_board (
  user_id uuid primary key references auth.users(id) on delete cascade,
  player_tag text not null check (char_length(btrim(player_tag)) between 3 and 20),
  nickname text not null check (char_length(btrim(nickname)) between 1 and 40),
  clan_tag text default '',
  clan_name text default '',
  town_hall int not null default 19 check (town_hall between 1 and 25),
  overall_pct int not null default 0 check (overall_pct between 0 and 100),
  hero_sum int not null default 0 check (hero_sum between 0 and 2000),
  ready_epics int not null default 0 check (ready_epics between 0 and 100),
  mythic_count int not null default 0 check (mythic_count between 0 and 50),
  unlocked_badges int not null default 0 check (unlocked_badges between 0 and 50),
  war_stars int not null default 0 check (war_stars between 0 and 50000),
  triple_rate numeric(5,1) default 0 check (triple_rate between 0 and 100),
  fastest_triple_sec int check (fastest_triple_sec is null or fastest_triple_sec between 10 and 180),
  clan_days int default 0 check (clan_days between 0 and 6000),
  chief_title text default '',
  badges jsonb not null default '[]'::jsonb,
  is_public boolean not null default true,
  updated_at timestamptz not null default now()
);

create index if not exists idx_chief_honors_board_public_pct
  on public.chief_honors_board (overall_pct desc, hero_sum desc)
  where is_public = true;

drop trigger if exists trg_chief_honors_board_updated_at on public.chief_honors_board;
create trigger trg_chief_honors_board_updated_at
  before update on public.chief_honors_board
  for each row
  execute function public.touch_phase2_updated_at();

grant select on public.chief_honors_board to anon, authenticated;
grant insert, update, delete on public.chief_honors_board to authenticated;

alter table public.chief_honors_board enable row level security;

drop policy if exists "chief_honors_board_select_public" on public.chief_honors_board;
create policy "chief_honors_board_select_public"
  on public.chief_honors_board
  for select
  to anon, authenticated
  using (is_public = true);

drop policy if exists "chief_honors_board_select_own" on public.chief_honors_board;
create policy "chief_honors_board_select_own"
  on public.chief_honors_board
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "chief_honors_board_insert_own" on public.chief_honors_board;
create policy "chief_honors_board_insert_own"
  on public.chief_honors_board
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "chief_honors_board_update_own" on public.chief_honors_board;
create policy "chief_honors_board_update_own"
  on public.chief_honors_board
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "chief_honors_board_delete_own" on public.chief_honors_board;
create policy "chief_honors_board_delete_own"
  on public.chief_honors_board
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 6. 长期 30~365 天 13 盟趋势归档（public.alliance_daily_history）
-- ============================================================================
create table if not exists public.alliance_daily_history (
  day_date date not null,
  clan_tag text not null,
  clan_name text default '',
  member_count int default 0,
  total_donations int default 0,
  total_received int default 0,
  war_win_streak int default 0,
  raid_medals int default 0,
  suspect_count int default 0,
  snapshot jsonb not null default '{}'::jsonb,
  primary key (day_date, clan_tag)
);

create index if not exists idx_alliance_daily_history_clan_date
  on public.alliance_daily_history (clan_tag, day_date desc);

grant select on public.alliance_daily_history to anon, authenticated;
grant insert, update, delete on public.alliance_daily_history to authenticated;

alter table public.alliance_daily_history enable row level security;

drop policy if exists "alliance_daily_history_select_public" on public.alliance_daily_history;
create policy "alliance_daily_history_select_public"
  on public.alliance_daily_history
  for select
  to anon, authenticated
  using (true);

drop policy if exists "alliance_daily_history_insert_admin" on public.alliance_daily_history;
create policy "alliance_daily_history_insert_admin"
  on public.alliance_daily_history
  for insert
  to authenticated
  with check (public.is_alliance_admin());

drop policy if exists "alliance_daily_history_update_admin" on public.alliance_daily_history;
create policy "alliance_daily_history_update_admin"
  on public.alliance_daily_history
  for update
  to authenticated
  using (public.is_alliance_admin())
  with check (public.is_alliance_admin());

drop policy if exists "alliance_daily_history_delete_admin" on public.alliance_daily_history;
create policy "alliance_daily_history_delete_admin"
  on public.alliance_daily_history
  for delete
  to authenticated
  using (public.is_alliance_admin());
