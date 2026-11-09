-- v3 (docs/erd.md): 관리자 페이지, 중복 요청 방지(멱등)
-- 이메일 회원가입·구글 로그인은 Supabase Auth 설정이라 스키마 변경이 없다.

-- 1. 관리자 ------------------------------------------------------------------
-- 지정·해제는 SQL Editor에서만 한다. 클라이언트 정책이 없으므로 스스로 관리자가 될 수 없다.
create table public.admins (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  granted_at  timestamptz not null default now(),
  note        text
);
alter table public.admins enable row level security;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- 관리자 KPI 대시보드 데이터 (docs/erd.md 시나리오 3·5)
create function public.admin_kpi(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;

  with t as (
    select r.judge_mode, r.pace_source, r.crosswalk_count,
           r.predicted_run_sec + r.expected_wait_sec as predicted_sec,
           tr.boarded, tr.arrived_at, tr.run_started_at
    from public.recommendations r
    join public.trip_results tr on tr.recommendation_id = r.id
    where r.is_recommended and r.created_at >= p_from and r.created_at < p_to
  ), s as (
    select user_id, mode, created_at
    from public.searches
    where created_at >= p_from and created_at < p_to
  )
  select jsonb_build_object(
    'range', jsonb_build_object('from', p_from, 'to', p_to),
    'runs_started', (select count(*) from t),
    'runs_reported', (select count(*) from t where boarded is not null),
    'boarding_success_rate', (select avg(boarded::int) from t where boarded is not null),
    'mean_abs_eta_error_ratio', (
      select avg(abs(extract(epoch from arrived_at - run_started_at) - predicted_sec) / nullif(predicted_sec, 0))
      from t where arrived_at is not null),
    'by_judge_mode', coalesce((select jsonb_agg(x) from (
      select judge_mode, count(*) filter (where boarded is not null) as reported,
             avg(boarded::int) filter (where boarded is not null) as boarding_success_rate
      from t group by judge_mode) x), '[]'::jsonb),
    'by_pace_source', coalesce((select jsonb_agg(x) from (
      select pace_source, count(*) filter (where boarded is not null) as reported,
             avg(boarded::int) filter (where boarded is not null) as boarding_success_rate
      from t group by pace_source) x), '[]'::jsonb),
    'by_crosswalk_count', coalesce((select jsonb_agg(x order by crosswalk_count) from (
      select crosswalk_count, count(*) filter (where boarded is not null) as reported,
             avg(boarded::int) filter (where boarded is not null) as boarding_success_rate
      from t group by crosswalk_count) x), '[]'::jsonb),
    'searches_by_mode', coalesce((select jsonb_object_agg(mode, n) from (
      select mode, count(*) as n from s group by mode) x), '{}'::jsonb),
    'active_users', (select count(distinct user_id) from s),
    -- 기간 안에 서로 다른 날(KST) 2일 이상 검색한 사용자 비율
    'revisit_rate', (select avg((days >= 2)::int) from (
      select user_id, count(distinct (created_at at time zone 'Asia/Seoul')::date) as days
      from s where user_id is not null group by user_id) x),
    'users_total', (select count(*) from auth.users),
    'users_anonymous', (select count(*) from auth.users where is_anonymous),
    'users_by_provider', coalesce((select jsonb_object_agg(provider, n) from (
      select provider, count(distinct user_id) as n from auth.identities group by provider) x), '{}'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke execute on function public.is_admin()                             from public, anon;
revoke execute on function public.admin_kpi(timestamptz, timestamptz)    from public, anon;
grant  execute on function public.is_admin()                             to authenticated;
grant  execute on function public.admin_kpi(timestamptz, timestamptz)    to authenticated;

-- 2. 중복 요청 방지 ----------------------------------------------------------
-- Edge Function은 외부 API를 부르기 전에 이 키로 searches를 먼저 insert한다.
-- 기본값은 키 없이 들어온 기존 행을 채우기 위한 것이다.
alter table public.searches
  add column client_request_id uuid not null default gen_random_uuid(),
  add constraint searches_user_request_key unique (user_id, client_request_id);

alter table public.recommendations
  add constraint recommendations_search_mode_key unique (search_id, judge_mode);

-- 3. 멱등 RPC: 같은 요청을 다시 보내면 같은 결과, 다른 값으로 바꾸려는 요청만 거부 ---
create or replace function public.start_run(p_recommendation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_search uuid;
begin
  select r.search_id into v_search
  from public.recommendations r
  where r.id = p_recommendation_id and r.user_id = auth.uid();

  if not found then
    raise exception 'recommendation not found' using errcode = 'P0002';
  end if;

  begin
    insert into public.trip_results (recommendation_id, search_id)
    values (p_recommendation_id, v_search);
  exception when unique_violation then
    -- 같은 추천으로 이미 시작했다면 성공으로 본다(재요청·동시 요청)
    if exists (select 1 from public.trip_results where recommendation_id = p_recommendation_id) then
      return;
    end if;
    raise exception 'another run already started for this search' using errcode = '23505';
  end;
end;
$$;

create or replace function public.mark_arrived(p_recommendation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_arrived timestamptz;
  v_reported timestamptz;
begin
  select t.arrived_at, t.reported_at into v_arrived, v_reported
  from public.trip_results t
  join public.recommendations r on r.id = t.recommendation_id
  where t.recommendation_id = p_recommendation_id and r.user_id = auth.uid()
  for update of t;

  if not found then
    raise exception 'trip not found' using errcode = 'P0002';
  end if;
  if v_arrived is not null then
    return;  -- 이미 도착 처리됨: 첫 시각을 유지
  end if;
  if v_reported is not null then
    raise exception 'trip already reported' using errcode = 'P0001';
  end if;

  update public.trip_results
  set arrived_at = now(), arrival_source = 'manual'
  where recommendation_id = p_recommendation_id;
end;
$$;

create or replace function public.report_result(p_recommendation_id uuid, p_boarded boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_boarded boolean;
  v_reported timestamptz;
begin
  if p_boarded is null then
    raise exception 'p_boarded is required' using errcode = '22004';
  end if;

  select t.boarded, t.reported_at into v_boarded, v_reported
  from public.trip_results t
  join public.recommendations r on r.id = t.recommendation_id
  where t.recommendation_id = p_recommendation_id and r.user_id = auth.uid()
  for update of t;

  if not found then
    raise exception 'trip not found' using errcode = 'P0002';
  end if;
  if v_reported is not null then
    if v_boarded = p_boarded then
      return;  -- 같은 보고를 다시 보냄
    end if;
    raise exception 'trip already reported with a different result' using errcode = 'P0001';
  end if;

  update public.trip_results
  set boarded = p_boarded, reported_at = now()
  where recommendation_id = p_recommendation_id;
end;
$$;

create or replace function public.hide_search(p_search_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.searches
  set hidden_at = coalesce(hidden_at, now())
  where id = p_search_id and user_id = auth.uid();

  if not found then
    raise exception 'search not found' using errcode = 'P0002';
  end if;
end;
$$;
