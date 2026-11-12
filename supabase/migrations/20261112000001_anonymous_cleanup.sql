-- 익명 계정 30일 정리 (docs/erd.md 3.4 조건 3)
-- 익명 사용자가 DB를 불리지 않게 만든 지 30일 지난 익명 계정을 매일 지운다.
-- profiles·pace_profiles는 CASCADE로 함께 지워지고, searches·recommendations는
-- user_id가 NULL이 되어(ON DELETE SET NULL) KPI용 기록으로 남는다.

create extension if not exists pg_cron;

create function public.cleanup_anonymous_users(p_days int default 30)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted int;
begin
  if p_days < 1 then
    raise exception 'p_days must be >= 1';
  end if;

  delete from auth.users
  where is_anonymous
    and created_at < now() - make_interval(days => p_days);

  get diagnostics deleted = row_count;
  return deleted;
end;
$$;

-- 예약 작업에서만 부른다. 클라이언트(anon·authenticated)는 호출할 수 없다
revoke execute on function public.cleanup_anonymous_users(int) from public, anon, authenticated;

-- 매일 04:00 KST(19:00 UTC). 다시 반영해도 작업이 겹치지 않게 같은 이름이 있으면 지우고 만든다
select cron.unschedule(jobid) from cron.job where jobname = 'cleanup-anonymous-users';
select cron.schedule('cleanup-anonymous-users', '0 19 * * *', $$select public.cleanup_anonymous_users()$$);
