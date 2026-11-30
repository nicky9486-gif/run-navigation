-- 뛰기 시작은 "뛰면 더 빨라요"로 추천된 정류장에서만 (보안 점검 2026-11-30)
-- 예전에는 소유자만 확인해서, 추천되지 않은 후보(더 빠른 버스 없음)로도 API를 직접 불러 뛰기를 시작할 수 있었다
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
  where r.id = p_recommendation_id and r.user_id = auth.uid() and r.is_recommended;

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
