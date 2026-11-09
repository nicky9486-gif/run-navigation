-- 시각을 서버 now()로 넣어야 하는 쓰기는 RPC로만 받는다 (docs/erd.md 5절).
-- security definer라 RLS를 우회하므로 각 함수가 auth.uid()로 소유자를 직접 검사한다.

-- [이 정류장으로 뛰기]. 같은 추천·같은 검색에 두 번째 호출은 unique 위반으로 실패한다.
create function public.start_run(p_recommendation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trip_results (recommendation_id, search_id)
  select r.id, r.search_id
  from public.recommendations r
  where r.id = p_recommendation_id and r.user_id = auth.uid();

  if not found then
    raise exception 'recommendation not found' using errcode = 'P0002';
  end if;
end;
$$;

-- [도착!]
create function public.mark_arrived(p_recommendation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.trip_results t
  set arrived_at = now(), arrival_source = 'manual'
  from public.recommendations r
  where t.recommendation_id = p_recommendation_id
    and r.id = t.recommendation_id
    and r.user_id = auth.uid()
    and t.arrived_at is null
    and t.reported_at is null;

  if not found then
    raise exception 'trip not found or already arrived' using errcode = 'P0002';
  end if;
end;
$$;

-- [탔어요] / [놓쳤어요]. 보고는 한 번만.
create function public.report_result(p_recommendation_id uuid, p_boarded boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_boarded is null then
    raise exception 'p_boarded is required' using errcode = '22004';
  end if;

  update public.trip_results t
  set boarded = p_boarded, reported_at = now()
  from public.recommendations r
  where t.recommendation_id = p_recommendation_id
    and r.id = t.recommendation_id
    and r.user_id = auth.uid()
    and t.reported_at is null;

  if not found then
    raise exception 'trip not found or already reported' using errcode = 'P0002';
  end if;
end;
$$;

-- 최근 검색 숨기기(행은 KPI용으로 남긴다)
create function public.hide_search(p_search_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.searches
  set hidden_at = now()
  where id = p_search_id and user_id = auth.uid() and hidden_at is null;

  if not found then
    raise exception 'search not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.start_run(uuid)              from public, anon;
revoke execute on function public.mark_arrived(uuid)           from public, anon;
revoke execute on function public.report_result(uuid, boolean) from public, anon;
revoke execute on function public.hide_search(uuid)            from public, anon;
grant  execute on function public.start_run(uuid)              to authenticated;
grant  execute on function public.mark_arrived(uuid)           to authenticated;
grant  execute on function public.report_result(uuid, boolean) to authenticated;
grant  execute on function public.hide_search(uuid)            to authenticated;
