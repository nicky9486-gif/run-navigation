-- RLS (docs/erd.md 5절). 정책이 없는 동작은 거부된다.

alter table public.profiles        enable row level security;
alter table public.pace_profiles   enable row level security;
alter table public.pace_levels     enable row level security;
alter table public.default_paces   enable row level security;
alter table public.bus_stops       enable row level security;
alter table public.searches        enable row level security;
alter table public.recommendations enable row level security;
alter table public.trip_results    enable row level security;

-- 공용 읽기 전용
create policy "public read" on public.pace_levels   for select to anon, authenticated using (true);
create policy "public read" on public.default_paces for select to anon, authenticated using (true);
create policy "public read" on public.bus_stops     for select to anon, authenticated using (true);

-- profiles: 본인만 읽기, 비익명만 수정
create policy "own read" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy "own update, not anonymous" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

-- pace_profiles: 본인, 쓰기는 비익명만
create policy "own read" on public.pace_profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "own insert, not anonymous" on public.pace_profiles
  for insert to authenticated
  with check (user_id = (select auth.uid()) and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

create policy "own update, not anonymous" on public.pace_profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

create policy "own delete" on public.pace_profiles
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- searches: 본인 + 숨기지 않은 것. 생성은 Edge Function(service_role), 숨김은 RPC
create policy "own visible read" on public.searches
  for select to authenticated
  using (user_id = (select auth.uid()) and hidden_at is null);

-- recommendations: 본인 읽기만. 생성은 Edge Function(service_role)
create policy "own read" on public.recommendations
  for select to authenticated
  using (user_id = (select auth.uid()));

-- trip_results: 본인 추천에 속한 행 읽기만. 쓰기는 RPC
create policy "own read" on public.trip_results
  for select to authenticated
  using (exists (
    select 1 from public.recommendations r
    where r.id = recommendation_id and r.user_id = (select auth.uid())
  ));
