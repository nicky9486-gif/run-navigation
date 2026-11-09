-- 앱이 동작하려면 필요한 기준 데이터 (db push로 원격에도 들어가야 해서 seed.sql이 아닌 마이그레이션에 둔다)
-- RunRepeat x IAAF, 미국 5K 대회 기록(2018). 5K 완주 시간 ÷ 5 = 초/km. 인수인계 3번, docs/erd.md 6절

insert into public.default_paces (gender, min_age, max_age, normal_sec_per_km, source_name, source_url) values
  ('male',   null, 19,   378, 'RunRepeat x IAAF 2018', 'https://runrepeat.com/the-us-5k-stats-page'),
  ('female', null, 19,   464, 'RunRepeat x IAAF 2018', 'https://runrepeat.com/the-us-5k-stats-page'),
  ('male',   20,   29,   400, 'RunRepeat x IAAF 2018', 'https://runrepeat.com/the-us-5k-stats-page'),
  ('female', 20,   29,   465, 'RunRepeat x IAAF 2018', 'https://runrepeat.com/the-us-5k-stats-page'),
  ('male',   30,   39,   415, 'RunRepeat x IAAF 2018', 'https://runrepeat.com/the-us-5k-stats-page'),
  ('female', 30,   39,   483, 'RunRepeat x IAAF 2018', 'https://runrepeat.com/the-us-5k-stats-page'),
  ('male',   40,   49,   425, 'RunRepeat x IAAF 2018', 'https://runrepeat.com/the-us-5k-stats-page'),
  ('female', 40,   49,   500, 'RunRepeat x IAAF 2018', 'https://runrepeat.com/the-us-5k-stats-page'),
  ('male',   50,   59,   439, 'RunRepeat x IAAF 2018', 'https://runrepeat.com/the-us-5k-stats-page'),
  ('female', 50,   59,   527, 'RunRepeat x IAAF 2018', 'https://runrepeat.com/the-us-5k-stats-page'),
  ('male',   60,   null, 488, 'RunRepeat x IAAF 2018', 'https://runrepeat.com/the-us-5k-stats-page'),
  ('female', 60,   null, 584, 'RunRepeat x IAAF 2018', 'https://runrepeat.com/the-us-5k-stats-page'),
  -- 대체 행: 연령·성별 미입력 시 30대 여성(30대 중 가장 느린 값)
  (null,     null, null, 483, 'RunRepeat x IAAF 2018 (30대 여성)', 'https://runrepeat.com/the-us-5k-stats-page');

-- 수준별 평소 페이스: RunRepeat 성별 백분위(초급 50%, 중급 상위 30%, 상급 상위 10%)
insert into public.pace_levels (level, gender, percentile, normal_sec_per_km, source_url) values
  ('beginner',     'female', 50, 437, 'https://runrepeat.com/the-us-5k-stats-page'),
  ('beginner',     'male',   50, 376, 'https://runrepeat.com/the-us-5k-stats-page'),
  ('intermediate', 'female', 30, 368, 'https://runrepeat.com/the-us-5k-stats-page'),
  ('intermediate', 'male',   30, 322, 'https://runrepeat.com/the-us-5k-stats-page'),
  ('advanced',     'female', 10, 303, 'https://runrepeat.com/the-us-5k-stats-page'),
  ('advanced',     'male',   10, 265, 'https://runrepeat.com/the-us-5k-stats-page');
