-- ETA 평균 오차에서 이상치(도착 버튼을 바로 누르거나 한참 뒤에 누른 기록)를 빼고, 뺀 건수를 함께 돌려준다
-- 권한(grant/revoke)은 create or replace가 그대로 유지한다
create or replace function public.admin_kpi(p_from timestamptz, p_to timestamptz)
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
           tr.boarded, tr.arrived_at,
           extract(epoch from tr.arrived_at - tr.run_started_at) as actual_sec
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
    -- 이상치 제외: 실제 시간이 예측의 30% 미만(바로 누름)이거나 3배 초과(깜빡하고 늦게 누름)면 오차 평균에서 뺀다
    'mean_abs_eta_error_ratio', (
      select avg(abs(actual_sec - predicted_sec) / predicted_sec)
      from t where arrived_at is not null and predicted_sec > 0 and actual_sec between predicted_sec * 0.3 and predicted_sec * 3),
    'eta_included', (
      select count(*) from t
      where arrived_at is not null and predicted_sec > 0 and actual_sec between predicted_sec * 0.3 and predicted_sec * 3),
    'eta_excluded', (
      select count(*) from t
      where arrived_at is not null and not (predicted_sec > 0 and actual_sec between predicted_sec * 0.3 and predicted_sec * 3)),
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
