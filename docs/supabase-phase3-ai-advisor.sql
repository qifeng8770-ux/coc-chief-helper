-- ============================================================================
-- 部落冲突首领助手 · Phase 3 「0 元实时问 AI 军师」配额与安全计数脚本
-- 说明：
--   1. 在 Supabase 控制台左侧 SQL Editor 或本地 DBX 中整段执行即可（100% 幂等）
--   2. 依赖 Phase 2 已创建的 public.alliance_admins 表与 public.is_alliance_admin() 函数
--   3. 安全模型：
--      - public.get_ai_advisor_quota()：仅允许 authenticated 只读查询本人当日余额
--      - public.consume_ai_advisor_quota_for_user(uuid)：仅允许 service_role（Edge Function）原子扣减
--      - public.refund_ai_advisor_quota_for_user(uuid, date)：仅允许 service_role 按原始业务日期退还
--      - 显式删除/撤销旧无参写函数，彻底杜绝普通用户自行退费刷额度漏洞
-- ============================================================================

grant usage on schema public to anon, authenticated;

-- 清理历史旧无参写函数（防止普通 authenticated 残留执行权限）
drop function if exists public.consume_ai_advisor_quota();
drop function if exists public.refund_ai_advisor_quota();

-- ============================================================================
-- 1. 每日 AI 军师调用计数表（public.ai_usage_daily）
-- ============================================================================
create table if not exists public.ai_usage_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  call_count int not null default 0 check (call_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

alter table public.ai_usage_daily enable row level security;

revoke all on table public.ai_usage_daily from public, anon, authenticated;
grant select on table public.ai_usage_daily to authenticated;

drop policy if exists "ai_usage_daily_select_own" on public.ai_usage_daily;
create policy "ai_usage_daily_select_own"
  on public.ai_usage_daily
  for select
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 2. 查询当前登录用户今日 AI 军师配额（只读，供前端 authenticated 调用）
--    北京时间自然日重置：管理员/owner 20 次/天，普通注册用户 8 次/天
-- ============================================================================
create or replace function public.get_ai_advisor_quota()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid;
  v_today date;
  v_is_admin boolean;
  v_limit int;
  v_used int;
  v_remaining int;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '请先登录云端账号' using errcode = '28000';
  end if;

  v_today := (now() at time zone 'Asia/Shanghai')::date;
  v_is_admin := coalesce(public.is_alliance_admin(), false);
  v_limit := case when v_is_admin then 20 else 8 end;

  select coalesce(d.call_count, 0)
    into v_used
  from public.ai_usage_daily d
  where d.user_id = v_uid
    and d.usage_date = v_today;

  v_used := coalesce(v_used, 0);
  v_remaining := greatest(0, v_limit - v_used);

  return jsonb_build_object(
    'allowed', v_used < v_limit,
    'used', v_used,
    'limit', v_limit,
    'remaining', v_remaining,
    'usage_date', to_char(v_today, 'YYYY-MM-DD'),
    'is_admin', v_is_admin
  );
end;
$$;

-- ============================================================================
-- 3. 服务端专属原子扣减 1 次当日配额（仅授权 service_role，前端严禁调用）
-- ============================================================================
create or replace function public.consume_ai_advisor_quota_for_user(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date;
  v_is_admin boolean;
  v_limit int;
  v_used int;
begin
  if p_user_id is null then
    raise exception 'missing user_id' using errcode = '22023';
  end if;

  v_today := (now() at time zone 'Asia/Shanghai')::date;
  select exists (
    select 1
    from public.alliance_admins a
    where a.user_id is not null
      and a.user_id = p_user_id
  ) into v_is_admin;

  v_is_admin := coalesce(v_is_admin, false);
  v_limit := case when v_is_admin then 20 else 8 end;

  insert into public.ai_usage_daily (user_id, usage_date, call_count, updated_at)
  values (p_user_id, v_today, 1, now())
  on conflict (user_id, usage_date) do update
    set call_count = public.ai_usage_daily.call_count + 1,
        updated_at = now()
    where public.ai_usage_daily.call_count < v_limit
  returning call_count into v_used;

  if not found or v_used is null then
    select coalesce(d.call_count, v_limit)
      into v_used
    from public.ai_usage_daily d
    where d.user_id = p_user_id
      and d.usage_date = v_today;

    v_used := coalesce(v_used, v_limit);

    return jsonb_build_object(
      'allowed', false,
      'used', v_used,
      'limit', v_limit,
      'remaining', 0,
      'usage_date', to_char(v_today, 'YYYY-MM-DD'),
      'is_admin', v_is_admin
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'used', v_used,
    'limit', v_limit,
    'remaining', greatest(0, v_limit - v_used),
    'usage_date', to_char(v_today, 'YYYY-MM-DD'),
    'is_admin', v_is_admin
  );
end;
$$;

-- ============================================================================
-- 4. 服务端专属退还 1 次配额（按原始扣减 usage_date 精准退还，仅授权 service_role）
-- ============================================================================
create or replace function public.refund_ai_advisor_quota_for_user(
  p_user_id uuid,
  p_usage_date date
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_date date;
  v_is_admin boolean;
  v_limit int;
  v_used int;
  v_refunded boolean := false;
begin
  if p_user_id is null or p_usage_date is null then
    raise exception 'missing user_id or usage_date' using errcode = '22023';
  end if;

  v_date := p_usage_date;
  select exists (
    select 1
    from public.alliance_admins a
    where a.user_id is not null
      and a.user_id = p_user_id
  ) into v_is_admin;

  v_is_admin := coalesce(v_is_admin, false);
  v_limit := case when v_is_admin then 20 else 8 end;

  update public.ai_usage_daily
     set call_count = greatest(0, call_count - 1),
         updated_at = now()
   where user_id = p_user_id
     and usage_date = v_date
     and call_count > 0
  returning call_count into v_used;

  if found and v_used is not null then
    v_refunded := true;
  else
    select coalesce(d.call_count, 0)
      into v_used
    from public.ai_usage_daily d
    where d.user_id = p_user_id
      and d.usage_date = v_date;

    v_used := coalesce(v_used, 0);
  end if;

  return jsonb_build_object(
    'refunded', v_refunded,
    'allowed', v_used < v_limit,
    'used', v_used,
    'limit', v_limit,
    'remaining', greatest(0, v_limit - v_used),
    'usage_date', to_char(v_date, 'YYYY-MM-DD'),
    'is_admin', v_is_admin
  );
end;
$$;

-- 严格最小权限分配：
-- 1) 查询本人配额仅开放给 authenticated
revoke execute on function public.get_ai_advisor_quota() from public, anon;
grant execute on function public.get_ai_advisor_quota() to authenticated;

-- 2) 扣减与退费仅开放给受信任服务端 service_role，彻底禁止 public / anon / authenticated 直接调用
revoke all on function public.consume_ai_advisor_quota_for_user(uuid) from public, anon, authenticated;
revoke all on function public.refund_ai_advisor_quota_for_user(uuid, date) from public, anon, authenticated;
grant execute on function public.consume_ai_advisor_quota_for_user(uuid) to service_role;
grant execute on function public.refund_ai_advisor_quota_for_user(uuid, date) to service_role;
