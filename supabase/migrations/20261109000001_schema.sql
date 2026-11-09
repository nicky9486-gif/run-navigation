-- Run-Navigation 스키마 (docs/erd.md v2.1)

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  nickname    text,
  birth_year  smallint check (birth_year between 1900 and 2100),
  gender      text check (gender in ('male', 'female')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.pace_levels (
  level              text not null check (level in ('beginner', 'intermediate', 'advanced')),
  gender             text not null check (gender in ('male', 'female')),
  percentile         smallint not null,
  normal_sec_per_km  int not null check (normal_sec_per_km > 0),
  source_url         text not null,
  primary key (level, gender)
);

create table public.default_paces (
  id                 smallint generated always as identity primary key,
  gender             text check (gender in ('male', 'female')),  -- NULL = 성별 무관(대체 행)
  min_age            smallint,                                   -- NULL = 하한 없음
  max_age            smallint,                                   -- NULL = 상한 없음
  normal_sec_per_km  int not null check (normal_sec_per_km > 0),
  source_name        text not null,
  source_url         text not null,
  unique nulls not distinct (gender, min_age)
);

create table public.pace_profiles (
  user_id            uuid primary key references public.profiles (id) on delete cascade,
  level              text check (level in ('beginner', 'intermediate', 'advanced')),
  normal_sec_per_km  int not null check (normal_sec_per_km between 120 and 1200),
  sprint_sec_per_km  int check (sprint_sec_per_km between 120 and 1200),
  source             text not null check (source in ('level', 'manual')),
  updated_at         timestamptz not null default now(),
  check (sprint_sec_per_km is null or sprint_sec_per_km < normal_sec_per_km)
);

create table public.bus_stops (
  station_id  text primary key,
  name        text not null,
  mobile_no   text,
  lat         double precision not null,
  lng         double precision not null,
  region      text,
  updated_at  timestamptz not null default now()
);

create table public.searches (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  mode               text not null check (mode in ('run_eta', 'target_time', 'transfer')),
  dest_name          text not null,
  dest_lat           double precision not null,
  dest_lng           double precision not null,
  dest_place_id      text,
  run_distance_m     int,
  target_arrival_at  timestamptz,
  hidden_at          timestamptz
);
create index searches_user_recent_idx on public.searches (user_id, created_at desc);

create table public.recommendations (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid references public.profiles (id) on delete set null,
  search_id               uuid references public.searches (id) on delete set null,
  created_at              timestamptz not null default now(),
  algo_version            text not null,
  origin_lat              double precision not null,
  origin_lng              double precision not null,
  dest_lat                double precision not null,
  dest_lng                double precision not null,
  dest_name               text,
  station_id              text not null references public.bus_stops (station_id),
  route_id                text not null,
  route_name              text not null,
  bus_arrival_at          timestamptz not null,
  run_distance_m          int not null check (run_distance_m >= 0),
  pace_source             text not null check (pace_source in ('user', 'default')),
  judge_mode              text not null check (judge_mode in ('normal', 'sprint')),
  judge_pace_sec          int not null check (judge_pace_sec > 0),
  predicted_run_sec       int not null check (predicted_run_sec >= 0),
  crosswalk_count         smallint not null default 0 check (crosswalk_count >= 0),
  expected_wait_sec       int not null check (expected_wait_sec >= 0),
  conservative_wait_sec   int not null check (conservative_wait_sec >= 0),
  safety_buffer_sec       int not null check (safety_buffer_sec >= 0),
  required_pace_sec       int,  -- NULL = 남은 시간 0 이하라 도달 불가
  margin_sec              int not null,
  baseline_arrival_at     timestamptz,
  recommended_arrival_at  timestamptz,
  is_recommended          boolean not null
);
create index recommendations_user_recent_idx on public.recommendations (user_id, created_at desc);
create index recommendations_search_idx on public.recommendations (search_id);
create index recommendations_created_idx on public.recommendations (created_at);
create index recommendations_station_idx on public.recommendations (station_id);

create table public.trip_results (
  recommendation_id  uuid primary key references public.recommendations (id) on delete cascade,
  search_id          uuid unique references public.searches (id) on delete set null,  -- 검색당 [뛰기] 1회
  run_started_at     timestamptz not null default now(),
  arrived_at         timestamptz,
  arrival_source     text check (arrival_source in ('manual', 'gps')),
  boarded            boolean,
  reported_at        timestamptz
);

-- 가입(익명 포함) 시 profiles 행 생성
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 스파이크 때 이미 만들어진 사용자에게도 profiles 행을 채운다
insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;
