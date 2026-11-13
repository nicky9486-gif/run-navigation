# Run-Navigation ERD (v3)

> 상태: **v3** (v1 2026-11-05, v1.1 2026-11-06 개발자 결정, v2 2026-11-06 API 스파이크 결과 — `docs/spike.md`, v2.1 2026-11-09 감사·리뷰 수정과 마이그레이션 결정, **v3 2026-11-09 교수님 추가 요구 반영: 이메일 회원가입·구글 로그인, 관리자 페이지, 중복 요청 방지**). 마이그레이션: `supabase/migrations/`. 남은 확인: 낮 시간대 도착 예측값 형식(S2 재실행), 스파이크 S7(구글·이메일).
> 근거 문서: `Run-Navigation_인수인계.md` 13번 ERD 초안. 프로젝트 폴더에 CLAUDE.md가 없어 이 인수인계 문서를 기준으로 삼았다.
> 표기: **[확인 필요]** = 공식 문서·실데이터로 아직 확인하지 못한 내용. **[결정 필요]** = 개발자가 정해야 하는 내용.

---

## 0. 초안 대비 변경 요약

| 구분 | 내용 | 이유 |
|---|---|---|
| 이동 | 러닝 시작 시각을 `trip_results.run_started_at`으로 옮김 | 추천 생성 시각과 실제 출발 시각은 다르다. 출발 시각이 없으면 ETA 오차 KPI를 계산할 수 없다 |
| 변경 | `trip_results` 생성 시점: "탔어요"를 누를 때 → **"이 정류장으로 뛰기"를 누를 때** | 출발 시각을 기록하고, 추천 수락률도 잴 수 있다 |
| 추가 | `trip_results.arrived_at`, `arrival_source` | 탑승 보고 시각은 정류장 도착 시각이 아니다. ETA 오차를 구하려면 정류장 도착 시각이 따로 필요하다 |
| 교체 | `predicted_arrival_at` → `predicted_run_sec` + `expected_wait_sec` | 절대시각 예측은 출발 시각에 따라 달라진다. 소요시간(초)으로 저장해야 실제값과 바로 비교할 수 있다 |
| 추가 | `conservative_wait_sec`, `safety_buffer_sec`, `algo_version` | 화면 표시값(평균)과 판단값(보수값)이 다르다. 판단에 쓴 파라미터를 남겨야 튜닝 전후를 비교할 수 있다 |
| 추가 | `pace_source`, `baseline_arrival_at`, `route_id`, `dest_name` | 기본 페이스와 개인 페이스의 정확도를 나눠 보기 위해, "평균 단축 시간" KPI를 위해, 노선 매칭 키로 쓰기 위해 |
| 변경 | `recommendations.user_id`: NOT NULL → **NULL 허용, ON DELETE SET NULL** | 익명 사용자 정리(30일 삭제) 때 CASCADE로 지우면 KPI 원천 데이터가 사라진다 |
| 변경 | profiles–pace_profiles: 1:1 → **1:0..1** | 페이스를 입력하지 않은 사용자에게는 행이 없다(기본 페이스는 저장하지 않고 그때그때 계산한다) |
| 변경 | `default_paces.age_group`(문자열) → `min_age`/`max_age` | SQL에서 `birth_year`로 바로 조회할 수 있게. 연령·성별을 모를 때 쓸 **대체 행**(gender·age가 NULL)도 추가 |
| 변경 (v1.1) | 페이스 입력: 5km 기록 → **수준 선택(프리셋) + 평소·전력 직접 수정**. `pace_levels` 테이블 추가, `pace_profiles.sprint_sec_per_km`를 NULL 허용으로 | 판단에 쓰는 페이스를 직접 받기 위해. 수준을 고르면 평소 페이스가 미리 채워지고 사용자가 고칠 수 있다. 전력은 근거 데이터가 없어 직접 입력만 받는다. `default`는 저장하지 않는다 |
| 삭제 (v1.1) | **조깅 모드 제외**(`jog_sec_per_km` 삭제) | 환승 판단에는 의미가 없다. 근거 있는 조깅 값도 없다. 러닝 탭 토글은 평소/전력 2개. 원페이저·영상의 3개 토글과 달라지므로 중간 발표 때 변경 이유를 설명한다 |
| 변경 (v1.1) | `recommendations.user_max_pace_sec` → `judge_mode` + `judge_pace_sec` | 판단 기본값은 평소 페이스이고, 사용자가 전력으로 바꿀 수 있다. 어느 쪽으로 판단했는지 남겨야 성공률을 모드별로 비교할 수 있다 |
| 삭제 (v2) | `crosswalks` 테이블 | 스파이크 S5: 받은 경기도 횡단보도 CSV 3개 모두 신호시간이 없고 수원 데이터는 없다. S6: 카카오 도보 안내문("N개의 횡단보도 이용")으로 개수를 얻을 수 있다 |
| 변경 (v2) | `recommendations.route_id` NOT NULL, `searches.dest_place_id` 확정 | 스파이크 S2~S4 |
| **삭제 (v2.1)** | `recommendation_crosswalks` 테이블 | 대기시간이 모두 44초 상수라서 추천 행의 `crosswalk_count`와 대기 합계만 있으면 판단·KPI 검증이 된다. 두 테이블을 따로 insert할 때 어긋나는 문제도 사라진다. P3 신호 보정 때 위치 기록이 필요하면 다시 넣는다 |
| **삭제 (v2.1)** | `saved_routes` 테이블 | 즐겨찾기는 P3 기능이라 MVP에 없다. P3 때 마이그레이션 하나로 추가한다 |
| **삭제 (v2.1)** | `bus_stops.geom`(PostGIS) | 주변 정류소는 경기도 API가 반경으로 찾아준다. 캐시는 `station_id`로만 조회한다 |
| **변경 (v2.1)** | `bus_arrival_at` = **서버 `now()` + `predictTimeSec1`** | `queryTime`은 시간대 없는 KST 문자열이라 UTC로 도는 Edge Function에서 9시간 어긋난다(감사 1) |
| **추가 (v2.1)** | `trip_results.search_id` UNIQUE | 전력 토글로 같은 검색에 추천 행이 2개 생겨도 [뛰기]는 검색당 한 번만 기록된다(감사 3) |
| **변경 (v2.1)** | `recommendations.required_pace_sec` NULL 허용 | 남은 시간이 0 이하면 필요 페이스를 계산할 수 없다(NULL = 도달 불가) |
| **추가 (v3)** | 로그인 수단: **이메일 회원가입, 구글 로그인** (기존: 익명, 카카오) | 교수님 요구. 모든 수단이 `auth.users`에 모이므로 기존 테이블은 바뀌지 않는다(3.6) |
| **추가 (v3)** | `admins` 테이블, 관리자 KPI 함수 `admin_kpi` | 교수님 요구(관리자 페이지). 역할은 별도 테이블에 둔다(Supabase RBAC 문서 권장). `profiles`에 두면 사용자가 자기 행을 고쳐 관리자가 될 수 있다 |
| **추가 (v3)** | `searches.client_request_id` + UNIQUE(user_id, client_request_id), `recommendations` UNIQUE(search_id, judge_mode) | 교수님 요구(중복 요청 방지). [길찾기]·[추천]을 연달아 눌러도 행과 외부 API 호출이 한 번만 생긴다(4절 시나리오 6) |
| **변경 (v3)** | RPC `start_run`·`mark_arrived`·`report_result`·`hide_search`를 **멱등**으로 | 같은 요청을 다시 보내면 에러 대신 같은 결과를 돌려준다. 다른 값으로 바꾸려는 요청만 거부한다 |
| 제외 유지 | `run_records`(6번 기술 구조 초안에 있던 테이블) | MVP(P1)에는 필요 없다. P2 경사도 보정을 할 때 추가한다 |

---

## 1. ERD (Mermaid)

- 컬럼 주석의 `NN` = NOT NULL, `NULL` = NULL 허용.
- 타입은 PostgreSQL 기준이다. Mermaid 문법 제약 때문에 `double precision`은 `float8`로 적었다.
- 값 목록(gender, mode 등)은 enum 대신 **text + CHECK 제약**으로 둔다(값을 바꾸기 쉽다).

```mermaid
erDiagram
    auth_users ||--|| profiles : "1:1 (가입 시 트리거로 생성)"
    profiles ||--o| pace_profiles : "1:0..1"
    profiles ||--o| admins : "1:0..1 (관리자만)"
    profiles |o--o{ recommendations : "0..1:N (user_id NULL 허용)"
    profiles |o--o{ searches : "0..1:N (user_id NULL 허용)"
    searches |o--o{ recommendations : "0..1:N (환승 검색만)"
    searches |o--o| trip_results : "0..1:0..1 (검색당 뛰기 1회)"
    bus_stops ||--o{ recommendations : "1:N"
    recommendations ||--o| trip_results : "1:0..1"

    auth_users {
        uuid id PK "NN, Supabase 관리"
        boolean is_anonymous "NN, Supabase 관리"
    }

    profiles {
        uuid id PK,FK "NN, auth.users.id, ON DELETE CASCADE"
        text nickname "NULL, 카카오 identity_data.name"
        smallint birth_year "NULL"
        text gender "NULL, male|female"
        timestamptz created_at "NN, default now()"
        timestamptz updated_at "NN, default now()"
    }

    pace_profiles {
        uuid user_id PK,FK "NN, profiles.id, ON DELETE CASCADE"
        text level "NULL, beginner|intermediate|advanced, 고른 수준"
        int normal_sec_per_km "NN, 120~1200, 판단 기본값"
        int sprint_sec_per_km "NULL, 120~1200, normal보다 빨라야 함"
        text source "NN, level|manual(수준값을 고쳤거나 직접 입력)"
        timestamptz updated_at "NN, default now()"
    }

    admins {
        uuid user_id PK,FK "NN, profiles.id, ON DELETE CASCADE"
        timestamptz granted_at "NN, default now()"
        text note "NULL, 지정 사유"
    }

    pace_levels {
        text level PK "NN, beginner|intermediate|advanced"
        text gender PK "NN, male|female"
        smallint percentile "NN, RunRepeat 백분위 50|30|10"
        int normal_sec_per_km "NN, 평소 페이스만(전력은 미제공)"
        text source_url "NN"
    }

    default_paces {
        smallint id PK "NN, identity"
        text gender "NULL = 성별 무관(대체 행: 483초 = RunRepeat 30대 여성)"
        smallint min_age "NULL = 하한 없음"
        smallint max_age "NULL = 상한 없음"
        int normal_sec_per_km "NN"
        text source_name "NN, RunRepeat x IAAF 2018"
        text source_url "NN"
    }

    bus_stops {
        text station_id PK "NN, 경기도 stationId"
        text name "NN"
        text mobile_no "NULL, 정류소 번호(API 값 앞 공백 trim)"
        float8 lat "NN"
        float8 lng "NN"
        text region "NULL"
        timestamptz updated_at "NN, 캐시 갱신 시각"
    }

    recommendations {
        uuid id PK "NN, UNIQUE(search_id, judge_mode)"
        uuid user_id FK "NULL, profiles.id, ON DELETE SET NULL"
        uuid search_id FK "NULL, searches.id, ON DELETE SET NULL"
        timestamptz created_at "NN, default now()"
        text algo_version "NN, 판단 로직 버전"
        float8 origin_lat "NN"
        float8 origin_lng "NN"
        float8 dest_lat "NN"
        float8 dest_lng "NN"
        text dest_name "NULL"
        text station_id FK "NN, bus_stops.station_id"
        text route_id "NN, 경기도 routeId"
        text route_name "NN, 노선 번호 문자열(API는 숫자/문자 혼재)"
        timestamptz bus_arrival_at "NN, now() + predictTimeSec1"
        int run_distance_m "NN"
        text pace_source "NN, user|default"
        text judge_mode "NN, normal|sprint (기본 normal)"
        int judge_pace_sec "NN, 판단에 쓴 페이스"
        int predicted_run_sec "NN, 순수 러닝 시간"
        smallint crosswalk_count "NN, default 0, 카카오 안내문 파싱 합"
        int expected_wait_sec "NN, 44 x 개수(화면 표시)"
        int conservative_wait_sec "NN, 66 x 개수(판단)"
        int safety_buffer_sec "NN, 현재 60"
        int required_pace_sec "NULL = 도달 불가(남은 시간 0 이하)"
        int margin_sec "NN, 음수 가능"
        timestamptz baseline_arrival_at "NULL, 추정: 검색시각 + 카카오 totalTime"
        timestamptz recommended_arrival_at "NULL, 추정: 버스도착 + 이후 소요"
        boolean is_recommended "NN"
    }

    trip_results {
        uuid recommendation_id PK,FK "NN, ON DELETE CASCADE"
        uuid search_id FK "NULL, UNIQUE, searches.id, ON DELETE SET NULL"
        timestamptz run_started_at "NN, default now(), 뛰기 버튼"
        timestamptz arrived_at "NULL, 도착 버튼 누른 시각"
        text arrival_source "NULL, manual|gps (MVP는 manual만)"
        boolean boarded "NULL = 미보고"
        timestamptz reported_at "NULL"
    }

    searches {
        uuid id PK "NN, gen_random_uuid()"
        uuid user_id FK "NULL, profiles.id, ON DELETE SET NULL"
        uuid client_request_id "NN, 클라이언트 요청 키, UNIQUE(user_id, client_request_id)"
        timestamptz created_at "NN, default now()"
        text mode "NN, run_eta|target_time|transfer"
        text dest_name "NN"
        float8 dest_lat "NN"
        float8 dest_lng "NN"
        text dest_place_id "NULL, 카카오 장소 ID"
        int run_distance_m "NULL, 도보 경로 거리"
        timestamptz target_arrival_at "NULL, target_time 모드만"
        timestamptz hidden_at "NULL, 최근 검색에서 숨김"
    }
```

`pace_levels`는 FK 없는 조회용 테이블이다. 화면에서 수준을 고르면 (level, profiles.gender)로 조회해 평소 페이스를 미리 채우고, 성별을 모르면 female 값을 쓴다. 그 값은 pace_profiles에 복사되므로 pace_profiles.level은 "어느 수준에서 시작했는지" 기록용이다.

`default_paces`도 FK 관계가 없는 조회용 테이블이라 선을 긋지 않았다. 조회 조건은 `profiles.gender`와 `birth_year`에서 계산한 나이이고, 조건에 맞는 행이 없으면 대체 행(gender·min_age·max_age가 모두 NULL)을 쓴다.

### 카디널리티 정리
| 관계 | 카디널리티 | 설명 |
|---|---|---|
| auth.users – profiles | 1:1 | `auth.users`에 insert될 때 트리거로 profiles 행을 만든다. 익명 사용자도 포함한다 |
| profiles – pace_profiles | 1:0..1 | 페이스를 입력한 사용자에게만 행이 있다 |
| profiles – admins | 1:0..1 | 관리자로 지정된 사용자에게만 행이 있다. 지정은 SQL Editor에서만 한다 |
| profiles – recommendations | 0..1:N | 사용자가 삭제되면 user_id가 NULL이 되고, 행은 KPI용으로 남는다 |
| profiles – searches | 0..1:N | recommendations와 같은 이유로 SET NULL |
| searches – recommendations | 0..1:N | 환승 검색에서 나온 추천만 search_id를 가진다. 전력 토글을 누르면 같은 검색에 행이 하나 더 생긴다 |
| searches – trip_results | 0..1:0..1 | `trip_results.search_id` UNIQUE. 검색 하나에 [뛰기]는 한 번만 |
| bus_stops – recommendations | 1:N | |
| recommendations – trip_results | 1:0..1 | "이 정류장으로 뛰기"를 누른 추천에만 행이 생긴다 |

---

## 2. 테이블별 존재 이유

| 테이블 | 필요한 기능 / KPI |
|---|---|
| profiles | P1 페이스 초기 설정: 연령·성별로 기본 페이스를 고른다. 로그인 필수 요구사항(카카오 닉네임) |
| pace_profiles | P1 페이스 초기 설정, P1 러닝 ETA 길찾기(평소·전력 모드), P1 환승 추천(평소 = 판단 기본, 전력 = 카드에서 선택) |
| pace_levels | P1 페이스 초기 설정: 수준(초급·중급·상급)을 고르면 평소 페이스를 미리 채운다. RunRepeat 성별 백분위(초급 50%, 중급 상위 30%, 상급 상위 10%). 공용 읽기 전용 |
| default_paces | P1 페이스 초기 설정: 미입력 시 연령·성별 기본 페이스(RunRepeat) |
| bus_stops | P1 러닝 환승 추천: 주변 정류소 캐시. 리스크 5(API 호출 한도) 대응 |
| recommendations | P1 환승 추천의 판단 기록. KPI(ETA 오차, 탑승 성공률, 평균 단축 시간)의 예측값 원천. 횡단보도 개수·대기 합계(리스크 1, 오차 예산)도 여기에 남긴다 |
| trip_results | KPI: 탑승 성공률(boarded), ETA 오차(run_started_at~arrived_at), 추천 수락률(행 존재 여부) |
| admins | 관리자 페이지(교수님 요구): KPI 대시보드 접근 권한 |
| searches | 중복 요청 방지의 기준 행(`client_request_id`). 사용자 기능: 최근 검색한 목적지. KPI: 러닝 탭 사용률(mode별 건수), 재방문율(사용자별 방문 주·일 수). P1 러닝 ETA 길찾기·목표 시간 역계산은 이 테이블에만 기록이 남는다 |

---

## 3. 비로그인 처리 방식

### 3.1 Supabase 공식 문서 확인 결과 (2026-11-05)

| 항목 | 확인 내용 | 출처 |
|---|---|---|
| 익명 로그인 지원 | **지원한다.** 대시보드 Auth Providers에서 켜고 `supabase.auth.signInAnonymously()`를 호출한다 | [auth-anonymous](https://supabase.com/docs/guides/auth/auth-anonymous) |
| 익명 사용자의 역할 | `authenticated` 역할을 쓴다. JWT에 `is_anonymous` 클레임이 있어서 RLS에서 `auth.jwt()->>'is_anonymous'`로 구분할 수 있다 | 같은 페이지 |
| 익명 계정의 한계 | 로그아웃하거나, 브라우저 데이터를 지우거나, 기기를 바꾸면 계정에 다시 접근할 수 없다 | 같은 페이지 |
| 영구 계정 전환 | 아이덴티티를 연결해서 전환한다. OAuth는 `linkIdentity({ provider })`를 쓴다. **수동 연결(manual linking)을 켜야 한다** | 같은 페이지, [auth-identity-linking](https://supabase.com/docs/guides/auth/auth-identity-linking) |
| 수동 연결 상태 | 문서에 **"Manual linking (beta)"**라고 표시되어 있다. 프로젝트 인증 설정에서 켠다. 로그인한 상태에서만 호출할 수 있다 | auth-identity-linking |
| 이미 다른 계정에 연결된 카카오 | 에러 코드 `identity_already_exists`가 있다. 문서는 이 경우의 처리를 앱에 맡긴다 | [error-codes](https://supabase.com/docs/guides/auth/debugging/error-codes) |
| 레이트 리밋 | 익명 로그인은 **IP 기준 시간당 30회**다. 대시보드에서 바꿀 수 있다 | auth-anonymous |
| 악용 방지 | 익명 사용자가 DB 크기를 불릴 수 있어서 **invisible CAPTCHA 또는 Cloudflare Turnstile 사용을 강하게 권장**한다 | auth-anonymous |
| 정리 | 자동 정리 기능은 없다. 30일 지난 익명 사용자를 `auth.users`에서 지우는 SQL 예시만 있다 | auth-anonymous |
| 카카오 이메일 | `account_email`은 비즈 앱에서만 쓸 수 있다 | [auth-kakao](https://supabase.com/docs/guides/auth/social-login/auth-kakao) |

### 3.2 스파이크 S1으로 확인한 것 (2026-11-06, 상세 `docs/spike.md` S1)
- 웹 OAuth `linkIdentity({ provider: 'kakao' })`는 **동작한다.** 단, 카카오 이메일 동의가 있어야 한다. 이메일 없이 연결하면 `email_address_invalid`로 실패한다(Supabase 카카오 provider는 `account_email`을 항상 요청한다) → **카카오 이메일 필수 동의**(결정 10)
- 연결 성공 시 user id 그대로, `is_anonymous`는 **즉시 false**. 새 JWT에도 바로 반영되어 세션 새로고침이 필요 없다
- 이미 연결된 카카오로 다시 연결하면 `identity_already_exists`가 **콜백 URL의 쿼리와 해시**로 돌아온다(`error=server_error`). 익명 세션은 유지된다
- 그 상태에서 `signInWithOAuth`를 호출하면 기존 계정으로 로그인된다
- 익명 access token 수명은 60분(프로젝트 기본값)

### 3.3 A안 / B안 비교

| 기준 | A안: 익명 로그인 | B안: nullable user_id + guest_id |
|---|---|---|
| RLS | `auth.uid() = user_id` 정책 하나로 로그인·비로그인 모두 처리한다 | guest_id는 클라이언트가 만든 값이라 서버가 검증할 수 없다. **모든 guest 읽기·쓰기를 Edge Function(service role)으로 돌려야 한다** |
| 로그인 후 기록 유지 | 같은 uuid에 카카오를 연결하므로 **이관 작업이 없다** | 로그인할 때 `guest_id → user_id` 이관 로직을 직접 짜야 한다 |
| 스키마 | user_id 하나로 단순하다 | 테이블마다 `user_id NULL` + `guest_id NULL` + 체크 제약이 필요하다 |
| 외부 의존·제약 | 수동 연결이 **beta**다. IP당 시간당 30회 제한(**캠퍼스 와이파이·발표 시연 때 위험**). CAPTCHA 권장. 익명 계정 정리 필요 | Supabase 기능 의존이 적다 |
| 보안 | Supabase가 발급한 JWT로 신원을 확인한다 | guest_id를 아는 사람이면 누구나 그 기록에 접근할 수 있다 |
| 구현량 | 적다 | 많다 |

### 3.4 결정: **A안(익명 로그인) 채택** (2026-11-06, S1로 동작 확인)

함께 적용할 조건:
1. 익명 로그인 레이트 리밋(30회/시간/IP)을 발표·시연 전에 대시보드에서 올린다.
2. Cloudflare Turnstile(또는 invisible CAPTCHA)을 붙인다. 붙이지 않는다면 그 이유를 문서로 남긴다. **[완료, 2026-11-12]** Invisible 위젯, Supabase Auth CAPTCHA 켬. 익명 접속·이메일 가입·이메일 로그인에 토큰을 보낸다(`src/auth/captcha.ts`). 카카오·구글(OAuth)은 검사 대상이 아니다.
3. 익명 계정은 30일 뒤 삭제하는 정리 작업을 둔다**[완료, 2026-11-12]** `supabase/migrations/20261112000001_anonymous_cleanup.sql`: pg_cron 작업 `cleanup-anonymous-users`가 매일 04:00 KST에 만든 지 30일 지난 익명 계정을 지운다(클라이언트 호출 불가). 한계: 30일 넘게 익명으로 계속 쓰던 사용자도 지워지고 새 익명 계정으로 다시 시작한다. `recommendations.user_id`는 `ON DELETE SET NULL`이라 KPI 데이터는 남는다.

### 3.5 로그인 흐름 (A안)
1. 첫 방문: 세션이 없으면 `signInAnonymously()`를 호출한다. 트리거가 profiles 행을 만든다(모든 컬럼 NULL).
2. 카카오 로그인 버튼: 익명 세션이면 `linkIdentity({ provider: 'kakao' })`를 호출한다. 같은 uuid가 유지되므로 기존 기록이 그대로 남는다.
3. 연결 직후 클라이언트가 `identities[kakao].identity_data.name`으로 `profiles.nickname`을 업데이트한다(결정 10, 3-3). 연결 시점에는 `user_metadata`가 비어 있다.
4. 콜백 URL에 `identity_already_exists`(그 카카오·구글 계정이 이미 다른 사용자에 연결됨) 또는 `email_exists`(그 이메일의 사용자가 이미 있음, S7)가 오면 같은 수단의 `signInWithOAuth`로 기존 계정에 로그인한다. **익명 기록은 병합하지 않고 버린다**(결정 3). 행은 익명 uuid 아래 DB에 남고 KPI 집계에는 포함된다.
5. 익명 사용자는 연령·성별·페이스를 DB에 저장하지 않는다(결정 2).

### 3.6 로그인 수단 (v3: 이메일 회원가입·구글 추가)

| 수단 | 익명 상태에서 가입·연결 (기록 유지) | 이미 계정이 있을 때 (새 기기 등) | 닉네임 출처 |
|---|---|---|---|
| 카카오 | `linkIdentity({ provider: 'kakao' })` (S1 확인) | `signInWithOAuth({ provider: 'kakao' })` | `identities[kakao].identity_data.name` |
| 구글 | `linkIdentity({ provider: 'google' })` (S7 확인) | `signInWithOAuth({ provider: 'google' })` | `identities[google].identity_data.name` (S7 확인) |
| 이메일 회원가입 | `updateUser({ email, data: { nickname } })` → `updateUser({ password })` → **`refreshSession()`** (S7 확인: 즉시 비익명이 되지만 새 JWT는 새로고침해야 나온다) | `signInWithPassword({ email, password })` (S7 확인) | 가입 화면에서 입력 → `user_metadata.nickname` |

- 공통 규칙: 비익명 세션이 처음 시작되면 클라이언트가 `profiles.nickname`이 비어 있을 때 위 출처로 채운다.
- **같은 이메일의 OAuth 자동 연결**: OAuth로 로그인할 때 같은 이메일의 기존 사용자가 있으면 그 사용자에 연결된다(공식 문서, [auth-identity-linking](https://supabase.com/docs/guides/auth/auth-identity-linking)). **S7 확인**: 카카오 계정과 같은 Gmail로 구글 로그인 → 같은 user id, 관리자 권한 유지. 익명 상태에서 `linkIdentity`로 연결하면 `email_exists`로 거부된다.
- **메일 발송 제약**: Supabase 기본 메일 서버는 **프로젝트 팀원 주소에만, 시간당 2통** 보내고 운영용이 아니다(공식 문서, [auth-smtp](https://supabase.com/docs/guides/auth/auth-smtp)). 외부 SMTP인 Resend도 **본인 도메인을 인증해야** 다른 사람에게 보낼 수 있다([Resend 문서](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)).
- **결정 16(2026-11-10): 메일 인증을 끈다**(Supabase Email provider의 "Confirm email" 끔). 가입 즉시 계정이 확인된 것으로 처리된다. 익명 해제는 확인된 이메일이 있을 때만 일어나므로(S1 소스 확인), 인증을 끄면 가입 직후 익명이 풀릴 것으로 본다 [S7].
- **한계(발표 자료에 기재)**
  - 남의 이메일 주소로도 가입할 수 있다(소유 확인 없음)
  - 비밀번호 찾기 메일을 일반 사용자에게 보낼 수 없다(기본 메일 서버 제약). 그래서 화면에서 "비밀번호 찾기"를 뺀다
  - 해결책: 도메인을 구입해 Resend 등 외부 SMTP를 연결하고 메일 인증을 다시 켠다. 코드·DB 변경 없이 Supabase 설정만 바꾸면 된다

---

## 4. 시나리오 점검

### 시나리오 1: 비로그인 첫 접속 → 기본 페이스로 추천 → "탔어요"
| 단계 | 사용하는 테이블·컬럼 | 점검 결과 |
|---|---|---|
| 첫 접속, 익명 로그인 | auth.users(is_anonymous=true) → profiles 행 생성 | OK. 가입 트리거 |
| 기본 페이스 산출 | profiles.birth_year·gender가 NULL → default_paces 대체 행 | 대체 행 = 483초/km(RunRepeat 30대 여성 8:03) |
| 판단 페이스 | default_paces에는 평소 페이스만 있다 | 모든 사용자의 판단 기본값은 평소 페이스(`judge_mode='normal'`). 기본 페이스 사용자는 전력 값이 없으므로 전력 토글을 쓸 수 없다 |
| 주변 정류소 | bus_stops(없으면 경기도 주변정류소 API 조회 후 upsert) | OK |
| 도착정보·노선 매칭 | recommendations.route_name, route_id, bus_arrival_at | 카카오 버스 step 첫 좌표 → 경기도 주변정류소(이름 일치 중 **최근접**, 길 양쪽 같은 이름 주의) → 도착정보 routeName(문자열로 변환) 일치로 routeId (S2: 11/11, 26/26). **`predictTimeSec1`이 비어 있으면(운행 종료, `flag=PASS`) 그 노선은 후보에서 뺀다**(감사 2). `bus_arrival_at = now() + predictTimeSec1` |
| 도보 경로·횡단보도 | 카카오 도보 안내문 → recommendations.crosswalk_count | 시나리오 4 참고 |
| 판단 기록 | recommendations(pace_source='default', judge_mode='normal', judge_pace_sec, …) | 기본 페이스와 개인 페이스의 정확도를 따로 집계할 수 있다 |
| "이 정류장으로 뛰기" | RPC `start_run` → trip_results(run_started_at=now(), search_id) | 검색당 한 번만(UNIQUE). 같은 추천으로 다시 보내면 성공을 그대로 돌려주고(멱등), 같은 검색의 다른 추천으로 뛰려 하면 거부 |
| 정류장 도착 | RPC `mark_arrived` → trip_results.arrived_at, arrival_source='manual' | 화면 흐름: [이 정류장으로 뛰기] → 화면 전체 [도착!] → [탔어요]/[놓쳤어요] |
| "탔어요" | RPC `report_result` → trip_results.boarded, reported_at | 보고는 한 번만(reported_at이 NULL일 때만) |

### 시나리오 2: 카카오 로그인 → 페이스 입력 → 이전 기록 유지
| 단계 | 사용하는 테이블·컬럼 | 점검 결과 |
|---|---|---|
| 카카오 연결 | auth.users(같은 id, is_anonymous → false 즉시) | OK(S1 확인). id가 바뀌지 않으므로 기록을 옮길 필요가 없다 |
| 닉네임 반영 | profiles.nickname | 연결 직후 클라이언트가 업데이트(3.5-3). 이때 사용자는 이미 비익명이라 profiles UPDATE 정책을 통과한다 |
| 연령·성별 입력 | profiles.birth_year, gender | OK |
| 페이스 입력 | 수준 선택 → pace_levels 값이 미리 채워짐 → 평소를 고치거나 전력을 직접 입력 → pace_profiles | 입력 화면은 거리·시간·페이스를 자동 계산(가민 방식). DB에는 sec/km만 저장. 범위 120~1200초/km, 전력 < 평소를 DB CHECK로 막는다 |
| RLS 통과 | pace_profiles INSERT 정책이 is_anonymous=false를 요구 | OK. 연결 직후 JWT에 바로 반영된다(S1) |
| 예외: 기존 카카오 계정 | identity_already_exists | 기존 계정으로 로그인하고 익명 기록은 버린다(3.5-4) |

### 시나리오 3: 운영자가 지난주 탑승 성공률·평균 ETA 오차를 한 번에 조회
- 운영자는 Supabase SQL Editor에서 조회한다(postgres 역할이라 RLS를 우회한다). 앱 안에 관리자 역할은 두지 않는다.
- 정의
  - 탑승 성공률 = boarded=true 수 ÷ boarded가 NULL이 아닌 수 (추천 카드 기준, 미보고는 분모에서 제외)
  - ETA 오차율 = |실제 소요(arrived_at − run_started_at) − 예측 소요(predicted_run_sec + expected_wait_sec)| ÷ 예측 소요
  - 지난주 = 한국 시간 기준 직전 월요일 00:00 ~ 이번 주 월요일 00:00
- 검색당 [뛰기]가 한 번이라(`trip_results.search_id` UNIQUE) 같은 사람이 두 번 집계되지 않는다.

```sql
select
  count(*) filter (where t.boarded is not null)                         as reported_trips,
  avg(t.boarded::int) filter (where t.boarded is not null)              as boarding_success_rate,
  avg(abs(extract(epoch from t.arrived_at - t.run_started_at)
          - (r.predicted_run_sec + r.expected_wait_sec))
      / (r.predicted_run_sec + r.expected_wait_sec))
      filter (where t.arrived_at is not null)                           as mean_abs_eta_error_ratio
from recommendations r
join trip_results t on t.recommendation_id = r.id
where r.is_recommended
  and r.created_at >= (date_trunc('week', now() at time zone 'Asia/Seoul') - interval '7 days') at time zone 'Asia/Seoul'
  and r.created_at <  (date_trunc('week', now() at time zone 'Asia/Seoul')) at time zone 'Asia/Seoul';
```

- 남는 문제
  - 미보고율이 높으면 성공률이 편향된다. 놓친 사람은 보고하지 않을 가능성이 크다. `reported_trips` ÷ 뛰기 수를 함께 봐야 한다.
  - "평균 단축 시간"의 `baseline_arrival_at`·`recommended_arrival_at`은 추정값이다(카카오는 소요시간만 준다, S4). 후보 정류장이 카카오 경로에 없으면 후보당 카카오 1회 추가 호출이 필요해 후보 수를 제한한다.
  - "러닝 탭 사용·재방문율"은 `searches`로 계산한다. 익명 사용자는 브라우저가 바뀌면 다른 사람으로 집계되므로 재방문율은 낮게 나올 수 있다.

### 시나리오 4: 경로상 횡단보도 3개의 대기시간이 판단에 반영
| 단계 | 사용하는 테이블·컬럼 | 점검 결과 |
|---|---|---|
| 경로상 횡단보도 판정 | 카카오 도보 `steps[].properties.guidance`에서 `/(\d+)개의 횡단보도/` → N개, 그 외 `/횡단보도/` → 1개 | 스파이크 S6. 예: "2개의 횡단보도 이용" step + "횡단보도 이용" step = 3개 |
| 대기 계산 | 신호 유무·신호시간을 알 수 없으므로 상수: **평균 44초, 보수 66초 × 개수**(config) | recommendations.crosswalk_count = 3, expected_wait_sec = 132, conservative_wait_sec = 198 |
| 판단 반영 | conservative_wait_sec → required_pace_sec | 판단은 보수값, 화면 표시는 평균값 |
| 화면 표시 | expected_wait_sec, 오차 ±(22초 × 개수) | 상수 기준 |

- 남는 문제
  - **대기시간 상수**(결정 8): 평균 44초/개(서울시 실측 평균 보행대기 42.6·45.6초, 인수인계 8-1, https://mediahub.seoul.go.kr/archives/172891), 보수 66초/개. config로 분리해 실측값이 생기면 교체한다
    - 한계: 측정 방법·표본이 공개되지 않은 서울 교차로 2곳의 값이다. 상수가 맞는지는 `crosswalk_count`별 탑승 성공률로 검증한다
    - 신호등 없는 횡단보도도 44초가 붙어 보수적으로 치우친다
  - 안내문 파싱의 한계: 표본 5개뿐이다. 문구가 바뀌면 개수가 틀릴 수 있다 → 구현 때 `spike/out/s6/walk_0.json`(2개)·`walk_1.json`(1개)으로 파서 테스트를 만든다
  - 카카오는 횡단보도 step 시간에 약 30~35초를 이미 더해 두는 것으로 보인다(S6, 추정). 러닝 시간은 `거리 × 페이스`로 계산하고 카카오 time은 쓰지 않으므로 이중 계산은 없다

### 시나리오 5 (v3): 관리자가 관리자 페이지에서 지난주 KPI를 본다
| 단계 | 사용하는 테이블·함수 | 점검 결과 |
|---|---|---|
| 관리자 지정 | 개발자가 SQL Editor에서 `insert into admins (user_id) values (…)` | 클라이언트에는 admins 쓰기 정책이 없어 스스로 관리자가 될 수 없다 |
| 관리자 페이지 접근 | 화면은 RPC `is_admin()`으로 메뉴를 보여줄지 정한다 | 화면 숨김은 편의일 뿐이다. 실제 보호는 아래 RPC의 서버 검사다 |
| KPI 조회 | RPC `admin_kpi(p_from, p_to)` (security definer, 첫 줄에서 `is_admin()` 검사) | 탑승 성공률, 보고율, ETA 오차, 판단 모드·페이스 출처·횡단보도 개수별 성공률, 기능별 검색 수, 재방문율, 가입 수단별 사용자 수를 JSON 하나로 돌려준다. 시나리오 3의 SQL을 함수로 옮긴 것이다 |
| 일반 사용자가 호출 | 같은 RPC | `admin only` 에러(42501) |

### 시나리오 6 (v3): 사용자가 [추천]을 두 번 빠르게 누르거나 네트워크가 재시도한다
| 단계 | 처리 | 결과 |
|---|---|---|
| 버튼을 누름 | 클라이언트가 그 동작에 요청 키(`crypto.randomUUID()`)를 하나 만들고, 응답이 올 때까지 버튼을 비활성화한다. 재시도할 때도 같은 키를 쓴다 | 화면 단계에서 대부분 막힌다 |
| 같은 키가 서버에 두 번 도착 | Edge Function이 **외부 API를 부르기 전에** `searches`에 (user_id, client_request_id)로 먼저 insert한다. 두 번째 요청은 UNIQUE 위반 → 기존 검색과 그 추천을 그대로 돌려준다(아직 처리 중이면 "처리 중"을 돌려주고 클라이언트가 잠시 뒤 다시 조회) | 카카오·경기도 API 호출은 한 번만 일어난다 |
| 같은 검색·같은 판단 모드로 추천이 두 번 저장되려 함 | `recommendations` UNIQUE(search_id, judge_mode) | 두 번째 insert는 거부되고 기존 행을 쓴다 |
| [뛰기]·[도착!]·[탔어요]·검색 숨기기를 두 번 보냄 | 멱등 RPC: 이미 같은 상태면 성공을 그대로 돌려준다. 다른 값으로 바꾸려는 요청(예: 탔어요 뒤 놓쳤어요, 같은 검색의 다른 추천으로 뛰기)만 거부한다 | 사용자는 에러를 보지 않는다 |
| 페이스·프로필 저장을 두 번 보냄 | `pace_profiles`는 user_id가 PK라 upsert로 저장한다. profiles는 update | 같은 값이 두 번 저장되어도 결과가 같다(원래 멱등) |

---

## 5. RLS 정책

- 전제: A안. 모든 앱 사용자는 `authenticated` 역할이다(익명 포함). `is_anon`은 `(auth.jwt()->>'is_anonymous')::boolean`을 뜻한다.
- `service_role`(Edge Function)은 RLS를 우회한다. 운영자 조회는 SQL Editor(postgres)에서 한다.
- "—"는 정책 없음 = 거부.

| 테이블 | SELECT | INSERT | UPDATE | DELETE | 비고 |
|---|---|---|---|---|---|
| profiles | 본인 | — (가입 트리거) | 본인 + `not is_anon` | — (계정 삭제 시 CASCADE) | 익명 사용자는 연령·성별을 저장하지 않는다(결정 2) |
| pace_profiles | 본인 | 본인 + `not is_anon` | 본인 + `not is_anon` | 본인 | "로그인하면 페이스 저장" |
| default_paces | anon·authenticated 전체 | — | — | — | 공용 읽기 전용. 값은 마이그레이션으로 넣는다 |
| pace_levels | anon·authenticated 전체 | — | — | — | 공용 읽기 전용. 값은 마이그레이션으로 넣는다 |
| bus_stops | anon·authenticated 전체 | — | — | — | 공용 읽기 전용. 캐시 upsert는 Edge Function(service_role) |
| recommendations | 본인 | — (Edge Function이 service_role로 생성) | — | — | 클라이언트가 예측값을 위조하지 못하게 생성 권한을 주지 않는다 |
| trip_results | 본인 추천에 속한 행 | — (RPC `start_run`) | — (RPC `mark_arrived`, `report_result`) | — | 시각은 서버 `now()`로 넣는다. RPC는 security definer이고 내부에서 `auth.uid()`로 소유자를 검사한다. 보고한 뒤에는 바꿀 수 없다 |
| searches | 본인 + `hidden_at is null` | — (Edge Function이 service_role로 생성) | — (RPC `hide_search`) | — | "최근 검색 삭제"는 숨김 처리다. 행을 지우면 KPI가 사라지기 때문. 출발지 좌표는 저장하지 않는다 |
| admins | — | — | — | — | 클라이언트 정책 없음. 관리자 지정·해제는 SQL Editor(postgres)에서만. 확인은 RPC `is_admin()`, KPI는 RPC `admin_kpi()`(둘 다 security definer) |

참고: RLS 정책은 기본이 permissive(OR 결합)다. `not is_anon` 조건은 같은 정책 안에 AND로 넣는다.

---

## 6. 결정 목록 (개발자)

| 번호 | 항목 | 결정 |
|---|---|---|
| 1 | 비로그인 방식 | **A안(익명 로그인) 채택.** 레이트 리밋 상향, Turnstile, 30일 정리를 함께 적용 |
| 2 | 익명 사용자 저장 범위 | **연령·성별·페이스를 저장하지 않는다** |
| 3 | 기존 카카오 계정 사용자의 익명 기록 | **버린다**(병합 기능 없음) |
| 4 | 페이스 | 미입력 시 483초/km(30대 여성 8:03). 입력은 **수준 선택(RunRepeat 백분위로 평소 페이스 채움) + 평소 수정·전력 직접 입력**. 조깅 모드 제외. 전력 미입력 시 전력 토글 비활성. 입력 화면은 거리·시간·페이스 자동 계산. **판단 기본값은 평소**, 카드에서 매번 전력으로 바꿀 수 있음 |
| 5 | recommendations 저장 단위 | **검색 × 판단 모드당 최상위 후보 1행**. [뛰기]는 검색당 1회(`trip_results.search_id` UNIQUE) |
| 6 | 정류장 도착 시각 | **수동 버튼만**([도착!] → [탔어요]/[놓쳤어요]) |
| 7 | 러닝 탭 사용·재방문율 KPI | **`searches` 테이블.** 최근 검색 기능과 함께 쓴다 |
| 8 | 횡단보도 대기시간 | **고정 상수 44초/개(보수 66초)**, config로 분리 |
| 9 | ~~crosswalks PK~~ | v2에서 crosswalks 테이블 삭제로 무효 |
| 10 | 카카오 이메일 | **필수 동의**(S1 결과). `auth.users`에만 저장. `profiles.nickname`은 연결 직후 클라이언트가 `identity_data.name`으로 채운다 |
| 11 | 횡단보도 판정 | **카카오 도보 안내문 파싱**. crosswalks·recommendation_crosswalks 테이블 없음 |
| 13 | 로그인 수단 (v3) | 익명 + 카카오 + **구글 + 이메일 회원가입(이메일·비밀번호)**. 익명 상태에서 가입하면 기록이 이어진다. 같은 이메일의 OAuth 계정은 자동으로 한 사용자가 된다 |
| 14 | 관리자 페이지 (v3) | **KPI 대시보드**만. 권한은 `admins` 테이블, 데이터는 RPC `admin_kpi` |
| 16 | 이메일 인증 (v3) | **끈다.** 남의 이메일로 가입 가능, 비밀번호 찾기 불가를 발표 자료에 한계로 적는다(3.6). 로그인·회원가입 화면은 소셜 버튼 → "또는" → 이메일 입력 순서로 한 화면에 둔다 |
| 15 | 중복 요청 방지 (v3) | [길찾기]·[추천]과 모든 저장 버튼. 클라이언트 버튼 비활성화 + 요청 키(`client_request_id`) + DB UNIQUE + 멱등 RPC |
| 12 | 마이그레이션 범위·방식 (2026-11-09) | PostGIS 안 씀, 값 목록은 text + CHECK, `saved_routes`·`recommendation_crosswalks` 제외, `bus_stops` 유지, `npx supabase db push`로 원격 반영, git 저장소 사용 |

수준별 평소 페이스(RunRepeat 성별 백분위, 5K 완주 시간 ÷ 5, 출처 https://runrepeat.com/the-us-5k-stats-page). 백분위와 수준의 대응은 근거 없이 정한 값이라 탑승 데이터로 조정한다.

| 수준 | 백분위 | 여 /km (초) | 남 /km (초) |
|---|---|---|---|
| 초급 | 50% | 7:17 (437) | 6:16 (376) |
| 중급 | 상위 30% | 6:08 (368) | 5:22 (322) |
| 상급 | 상위 10% | 5:03 (303) | 4:25 (265) |

## 7. 스파이크 항목 (결과: `docs/spike.md`)
- [완료] 카카오 대중교통 노선명 ↔ 경기도 routeId 매칭 → 정류소 11/11, 노선 26/26
- [완료] 경기도 주변정류소 응답 필드 → `bus_stops` 컬럼 확정(mobileNo trim)
- [완료] `baseline_arrival_at`, `recommended_arrival_at` → 추정값으로 정의
- [완료] 카카오 `linkIdentity` → 이메일 동의 시 성공(3.2)
- [완료, 방향 전환] 횡단보도 → 카카오 도보 안내문 파싱
- [완료, 2026-11-12] 낮 시간대 `predictTimeSec1`: 초 단위 숫자로 온다(배포한 recommend 함수 호출로 확인, 예: 10번 버스 2분 후)
- [완료, 2026-11-12] 1.5km 후보(2026-11-13 2.5km로 넓힘, 알고리즘 v3. 환승 뒤 빨간 버스·직행 노선도 후보): 경기도 버스노선 조회 `getBusRouteStationListv2`가 노선 정류장 전체(좌표·`stationSeq`·`turnSeq`)를 준다. 도착정보 `staOrder` = `stationSeq`
- [완료, v3] S7: 익명 → 구글 연결(같은 이메일이면 `email_exists`), 구글 로그인 자동 연결, 익명 → 이메일 가입(즉시 비익명, JWT는 `refreshSession` 필요), 이메일 로그인
