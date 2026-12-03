# API 스파이크 결과

> 진행 중 (2026-11-06 시작). 표기는 erd.md와 같다: [확인 필요] = 미검증.
> 스파이크 코드: `spike/` (일회용, 앱 코드 아님). 키는 `spike/.env`(git 제외).

## 진행 현황
| # | 항목 | 상태 |
|---|---|---|
| S1 | 익명 로그인 → 카카오 linkIdentity | **통과(조건부)** — 카카오 이메일 동의가 있어야 연결된다(아래) |
| S2 | 카카오 노선명 ↔ 경기도 노선 매칭 | **통과**(정류소 11/11, 노선 26/26). 낮 시간대 재실행 필요(도착 예측값) |
| S3 | 경기도 정류소·도착정보 응답 필드 | **확인**(필드 목록 아래). 도착 예측값 형식은 낮에 재확인 |
| S4 | 카카오 대중교통 도착시각·장소 ID | **확인** — 절대 시각 없음(소요시간만), 장소 ID 있음 |
| S5 | 횡단보도 데이터 | **완료** — 받은 3개 시 파일 모두 신호시간 없음, 수원 파일은 없음 |
| S7 (v3) | 구글 로그인·이메일 회원가입 | **통과** — 아래 S7 절. 이메일 가입 직후 `refreshSession()` 필요 |
| S6 | 경로–횡단보도 판정 | **방향 전환** — 카카오 도보 안내문에 횡단보도가 나온다(5개 경로 중 4개). 공공데이터 매칭 대신 안내문 파싱 제안 |

---

## S1. 익명 로그인 → 카카오 linkIdentity

테스트 페이지: `spike/s1/index.html` (`node spike/s1/serve.mjs` → http://localhost:5500), supabase-js 2.49.4 (CDN), PKCE flow.

### 확인된 것 (실측)
| 항목 | 결과 |
|---|---|
| 익명 로그인 꺼져 있을 때 | `AuthApiError` status 422, code `anonymous_provider_disabled` |
| 익명 로그인 | 성공. `auth.users` id 생성, `getUser().is_anonymous = true`, identities 비어 있음 |
| JWT 클레임 | `role = authenticated`, `is_anonymous = true`, `amr = [{ method: "anonymous" }]` → RLS의 `auth.jwt()->>'is_anonymous'` 사용 가능 |
| 익명 access token 수명 | 60분(iat→exp). 프로젝트 기본값 |
| 수동 연결(manual linking) | 켜져 있음. `linkIdentity`가 에러 없이 카카오 인가 URL을 만들었다(꺼져 있으면 `manual_linking_disabled`가 나야 함) |
| **카카오 연결** | **실패: 카카오 KOE205**("서비스 설정에 오류"). `signInWithOAuth`도 같은 원인으로 `invalid_scope: account_email`이 콜백 URL에 돌아온다 |

### KOE205 원인
- Supabase가 카카오에 보내는 scope가 `account_email profile_image profile_nickname`으로 **고정**이다. 카카오 앱에는 닉네임 동의항목만 설정되어 있어서, 설정되지 않은 동의항목을 요청하면 KOE205가 난다.
- Supabase Auth 소스(`internal/api/provider/kakao.go`): 기본 scope 3개를 넣고, 사용자가 `scopes` 옵션을 주면 **뒤에 덧붙인다**(대체하지 않음). "Allow users without an email" 설정과는 관계없이 `account_email`을 항상 요청한다. https://github.com/supabase/auth/blob/master/internal/api/provider/kakao.go
- 따라서 기획 문서 11번의 "이메일을 요청하지 않는다"는 **Supabase 기본 카카오 provider로는 불가능**하다. Supabase 문서의 "Allow users without an email"은 사용자가 이메일 제공에 동의하지 않은 경우를 위한 설정으로 보인다. [확인 필요]

### 해결안
| 안 | 내용 | 비용 |
|---|---|---|
| **① 개인 개발자 비즈 앱 전환 (추천)** | 카카오 Developers → 앱 → 일반 → 비즈니스 정보 → 개인 개발자 비즈 앱 전환(본인 인증). 그다음 동의항목에서 `account_email`, `profile_image`를 **선택 동의**로 설정 | 콘솔 작업만 필요. 데브톡 사례(2026-07-30 카카오 답변)에서는 전환한 앱에 이메일 동의항목 권한이 이미 있다고 안내. 별도 심사가 필요한지는 [확인 필요] |
| ② ID 토큰 방식 | 카카오 OIDC를 켜고 `openid profile_nickname`만 요청해 id_token을 받은 뒤 `linkIdentity({ provider: 'kakao', token })`를 호출. auth-js 소스에 ID 토큰 연결 분기가 있다(`/token?grant_type=id_token`, `link_identity: true`) | 인가 코드를 id_token으로 바꾸려면 client secret이 필요해서 Edge Function이 하나 더 생긴다. supabase-js의 어느 버전부터 지원하는지 [확인 필요] |

**①의 실제 결과(2026-11-06): 불가.** 개인 개발자 비즈 앱으로 전환한 뒤에도 카카오계정(이메일)은 "권한 없음"이었다. "추가 기능 → 개인정보 동의항목" 신청은 **사업자 등록이 있어야 가능**하다고 안내받았다(개발자 확인). 따라서 **②(ID 토큰 방식)로 진행**한다. Supabase 기본 카카오 OAuth(`signInWithOAuth`, OAuth `linkIdentity`)는 이 프로젝트에서 쓰지 않는다.

②에 필요한 준비: 카카오 로그인 → OpenID Connect 활성화, `spike/.env`에 `KAKAO_CLIENT_SECRET` 추가(인가 코드 → ID 토큰 교환은 서버에서만 한다).

(참고) ①이 가능했다면 이메일은 **선택 동의**라서 사용자가 거부할 수 있다. 거부해도 "Allow users without an email" 덕분에 가입된다. 받은 이메일은 `auth.users`에만 들어가고 profiles에는 저장하지 않는다(ERD 변경 없음).

### 이후 경과 (2026-11-06 02:00~02:10 KST)
- 사업자 등록 없이 동의항목 화면에서 카카오계정(이메일)이 **"선택 동의"로 설정됐다**(개발자 화면 캡처로 확인). 전환이 늦게 반영된 것으로 보이나 경위는 확인하지 못했다. 이후 KOE205가 사라지고 카카오 동의 화면이 정상적으로 떴다.
- 따라서 ②(ID 토큰 방식)는 쓰지 않는다. `spike/s1`의 OIDC 코드는 비교용으로 남겨 두었고 실행하지 않았다.

### 연결 테스트 결과 (Supabase 기본 카카오 OAuth, supabase-js 2.115.0)
| # | 시나리오 | 결과 |
|---|---|---|
| 1 | 익명 사용자 → `linkIdentity`, 카카오 동의에서 **닉네임만**(이메일 거부) | **실패.** 콜백 URL에 `error=invalid_request`, `error_code=email_address_invalid`, "Email address \"\" is invalid". 익명 계정은 그대로(`is_anonymous=true`), 카카오는 연결되지 않음 |
| 2 | 같은 익명 사용자 → `linkIdentity`, **이메일까지 동의** | **성공.** user id 그대로(`9f13c7e1…`), `getUser().is_anonymous=false`, identities=[kakao] |
| 3 | 2 직후 JWT | **즉시 반영.** 새 access token에 `is_anonymous=false`, `amr=[{method:"oauth"}]`. `refreshSession` 불필요 |
| 4 | 로그아웃 → 새 익명 사용자(`65c86bb6…`) → 같은 카카오로 `linkIdentity` | **`identity_already_exists`.** 리다이렉트 URL의 쿼리와 해시 양쪽에 `error=server_error`, `error_code=identity_already_exists`, "Identity is already linked to another user". 익명 세션은 유지 |
| 5 | 4 상태에서 `signInWithOAuth({ provider: 'kakao' })` | **성공.** 기존 계정 `9f13c7e1…`로 로그인(`is_anonymous=false`). 익명 `65c86bb6…`의 기록은 남겨진다(결정 3: 버림) |

### 이메일 없는 연결이 실패하는 이유 (소스 확인, 일부 [확인 필요])
- Supabase Auth `linkIdentityToUser`(internal/api/identity.go): 대상 사용자에게 이메일이 없으면 identity에서 이메일을 가져온다. **`is_anonymous`를 false로 바꾸는 코드는 "확인된 이메일이 있는 경로"에만 있다.** 즉 이메일 없이 연결하면 에러가 나지 않더라도 익명 상태가 풀리지 않는 구조다.
- `email_address_invalid`를 내는 정확한 위치는 찾지 못했다 [확인 필요]. "Allow users without an email"(EmailOptional)은 콜백 초기의 "이메일 없음" 검사만 통과시키고, 연결 단계에는 적용되지 않는다.
- ID 토큰 방식(`linkIdentity({ token })`)도 같은 `linkIdentityToUser`를 쓰므로 같은 제약이 있을 것으로 본다 [확인 필요].

### 닉네임 위치
- 연결 직후(시나리오 2) `user_metadata`에는 `email_verified`만 있었다. 다음 로그인(시나리오 5) 뒤에는 `user_metadata`에 `name, full_name, preferred_username, user_name, avatar_url, email …`이 채워졌다.
- `identities[kakao].identity_data`에는 같은 키가 있다 → **`profiles.nickname`은 연결 시점에 `identity_data.name`에서 채운다**(auth.identities insert 트리거 또는 연결 후 클라이언트 업데이트, 마이그레이션 단계에서 결정).

### 결론과 결정 필요
- **A안은 동작한다.** 단, **카카오 이메일 동의가 있어야** 익명 → 카카오 연결이 된다.
- **결정(2026-11-06): 카카오계정(이메일)을 필수 동의로 변경.** 기획 문서 11번의 "이메일을 요청하지 않는다" 결정을 대체한다. 이메일은 `auth.users`에만 저장하고 앱 테이블에는 저장하지 않는다. 서비스 공개 전 개인정보처리방침에 "이메일(필수): 회원 식별"을 적는다.
- 필수 동의로 바꾼 뒤 확인할 것: 카카오 동의 화면에서 이메일이 (필수)로 표시되는지 [확인 필요]
- 로그인 버튼 분기 확정: 익명 세션이면 `linkIdentity` → `identity_already_exists`가 콜백 URL로 오면 `signInWithOAuth`로 재시도.
- 레이트 리밋·CAPTCHA·익명 정리는 3절 조건 그대로.

---

## S8. 노선 경유정류소 + 낮 시간 도착 예측 (2026-11-12)

- `getBusRouteStationListv2?routeId=200000185`(13-4번): 정류장 108개, 필드 `stationId, stationName, x, y, stationSeq, turnSeq, turnYn, mobileNo, regionName, centerYn, districtCd, adminName`. 회차 지점 `turnSeq=56`
- 아주대병원(202000005)은 `stationSeq=20`이고 도착정보의 `staOrder=20`과 같다 → 두 API를 바로 잇는다
- 길 건너편 같은 이름 정류장(203000066)은 `stationSeq=91`(회차 뒤) → "내릴 정류장보다 앞" 조건으로 자동 제외
- 카카오 대중교통 응답(아주대→수원역)에는 경로가 15개, 탑승 정류장이 4곳(아주대병원, 우만동선경아파트, 창현고교, 아주대삼거리)
- 낮 15시 배포 함수 호출: `predictTimeSec1`이 초 단위 숫자(예: 120초)로 옴. 첫 요청 3.1초, 같은 요청 키 재전송 0.25초(외부 호출 없음)

## S7. 구글 로그인·이메일 회원가입 (2026-11-10)

테스트 페이지: `spike/s1` (S7 버튼). 설정: Supabase Google provider 켬, Email provider의 "Confirm email" 끔(erd.md 결정 16).

| # | 시나리오 | 결과 |
|---|---|---|
| 1 | 새 익명 사용자 → `linkIdentity({ provider: 'google' })`, 그 Gmail이 이미 카카오 계정(관리자 `f4b35676…`)의 이메일 | **거부.** 콜백 URL 쿼리·해시에 `error=invalid_request`, `error_code=email_exists`, "A user with this email address has already been registered". 익명 세션 유지. **카카오 때의 `identity_already_exists`와 다른 코드** |
| 2 | 1 상태에서 `signInWithOAuth({ provider: 'google' })` | **기존 계정에 자동 연결.** user id `f4b35676…`, providers `[kakao, google]`, `is_admin()` = true 유지. 공식 문서의 OAuth 자동 연결과 일치 |
| 3 | 새 익명 사용자 → `updateUser({ email })` (메일 인증 끔) | **즉시 비익명.** `getUser().is_anonymous=false`, 이메일 확인됨, identities `[email]`. **단, 현재 JWT는 `is_anonymous: true` 그대로** → `refreshSession()` 후 `false`. 카카오·구글 연결은 새 토큰이 바로 나오지만 `updateUser`는 아니다 |
| 4 | 3 이후 `updateUser({ password })` → 로그아웃 → `signInWithPassword` | **성공.** 같은 user id `4117058a…`로 로그인 |

- 구글 닉네임 키: `identity_data.name`, `full_name` (카카오는 `name`, `full_name`, `preferred_username`, `user_name`)
- 남은 테스트 사용자: 이메일 계정 `4117058a…`(+rntest 주소), 익명 `c0b2ff29…`. 관리자 `f4b35676…`는 지우지 않는다

### 앱 구현 규칙 (S7 결과)
- 로그인 버튼: 익명 세션이면 `linkIdentity` → 콜백 URL의 `error_code`가 **`identity_already_exists` 또는 `email_exists`**이면 같은 수단의 `signInWithOAuth`로 다시 시도
- 이메일 회원가입: `updateUser({ email, data: { nickname } })` → `updateUser({ password })` → **`refreshSession()`** → profiles.nickname 채우기
- 이미 가입한 이메일로 회원가입을 시도하면 [확인 필요] 에러 형태(이번엔 미확인)

---

## S2~S4. 카카오 대중교통 ↔ 경기도 정류소·도착정보

스크립트: `spike/s2/run.mjs` (원본 응답은 `spike/out/s2/`, git 제외). 실행 2026-11-06 01:55 KST.
호출 수: 카카오 7회(대중교통 6 + 장소 검색 1), 경기도 정류소 7회, 경기도 도착정보 7회.

### 매칭 방법
1. 카카오 대중교통 응답에서 `steps[].properties.type = BUS`인 구간을 찾는다.
2. 그 구간의 `path.points[0]`(첫 좌표)을 탑승 정류장 위치로 보고 경기도 `getBusStationAroundListv2?x=경도&y=위도`로 주변 정류소를 조회한다.
3. 정류소 이름(`stationName`)이 카카오 `stops[0].name`과 같은 후보 중 **가장 가까운** 것을 고른다(같은 이름이 없으면 부분 일치 → 최근접 순).
4. 고른 정류소의 `getBusArrivalListv2?stationId=`에서 카카오 `vehicles[].name`과 같은 `routeName`을 찾아 `routeId`를 얻는다.

### 결과 (수원 6쌍, 경로 12개 중 버스 구간이 있는 경로 10개)
| 출발 → 도착 | 탑승 정류장(카카오) | 정류소 매칭 | 거리 | 노선 매칭 |
|---|---|---|---|---|
| 아주대 → 수원역 | 아주대.아주대학교병원 | 이름 일치 | 1m | 13-4, 720-2, 11-1, 32-4, 202, 20-2, 4500, 4000 모두 OK |
| 아주대 → 수원시청 | 아주대.아주대학교병원 / 중소기업은행 | 이름 일치 | 1m / 13m | 202, 20-2, 4500, 4000, 92-1, 92, 201 모두 OK |
| 광교중앙역 → 수원역 | 광교중앙.경기도청.아주대역환승센터(지하1층) | **부분 일치**(경기도 이름에 "(지하1층)" 없음) | 2m | 11 OK |
| 광교중앙역 → 수원역 | 광교중앙역.광교고등학교 | 이름 일치 | 15m | 13-4 OK |
| 영통역 → 아주대 | 살구골현대아파트.영통역4번출구 / 수원시청역9번출구… | 이름 일치 | 8m / 21m | 7000, 202, 20-2, 4500, 4000 OK |
| 성균관대역 → 수원시청 | (지하철만) | — | — | — |
| 수원종합운동장 → 영통역 | 수원KT위즈파크.행정동우회관… | 이름 일치 | 33m | 25, 64, 7770, 2007 OK |

**결론: 카카오 경로 → 경기도 stationId·routeId 매칭은 이 표본에서 100% 성공했다.** 노선 번호 문자열 매칭(기획 문서 8-5의 가정)은 유효하다.

### 매칭 시 주의점 (실측)
- **같은 이름 정류소가 길 양쪽에 있다.** 예: "아주대.아주대학교병원"은 1m·21m 거리에 2개(방향이 다름). 이름만으로 고르면 반대 방향 정류소를 고를 수 있어서 **거리로 골라야 한다.** 카카오 path 첫 좌표와 정답 정류소의 거리는 1~33m였다.
- 카카오 이름에 "(지하1층)" 같은 꼬리가 붙는 경우가 있다 → 괄호 제거 또는 부분 일치가 필요하다.
- 카카오 한 버스 구간의 `vehicles[]`에 **같은 구간을 가는 노선 여러 개**가 들어 있다(예: 4개). 환승 추천 후보는 이 노선들 중 가장 빨리 오는 것을 고르면 된다.

### 경기도 정류소 조회(`getBusStationAroundListv2`) 응답 필드
`centerYn, mobileNo, regionName, stationId, stationName, x, y, distance`
- `stationId`: 숫자(예: 202000005) / `mobileNo`: **앞에 공백이 붙은 문자열**(예: " 04237") → trim 필요, 앞자리 0 때문에 text로 저장
- `x`=경도, `y`=위도(숫자), `distance`=m. 반경 파라미터 없이 최대 약 500m(표본 최대 488m), 19개 반환
- `regionName`: "수원" 등 → `bus_stops.region`

### 경기도 도착정보(`getBusArrivalListv2`) 응답 필드
`routeId, routeName, routeTypeCd, routeDestId, routeDestName, staOrder, turnSeq, stationId, flag, predictTime1·2, predictTimeSec1·2, locationNo1·2, stationNm1·2, plateNo1·2, vehId1·2, lowPlate1·2, remainSeatCnt1·2, crowded1·2, taglessCd1·2`
- `routeId`: 숫자(9자리) / **`routeName`: 숫자와 문자열이 섞여 온다**(예: `81`은 number, `"720-1"`은 string) → 반드시 문자열로 변환 후 비교
- `predictTimeSec1`: 초 단위 도착 예측으로 보인다 → **`bus_arrival_at = now() + predictTimeSec1`**(2026-11-09 수정). `queryTime`("2026-11-06 01:55:42.790")은 시간대 없는 KST 문자열이라 UTC로 도는 Edge Function에서 그대로 쓰면 9시간 어긋난다
- **`predictTimeSec1`이 빈 문자열이면 그 노선은 후보에서 뺀다.** `Number("")`은 0이라 그대로 쓰면 "지금 도착"이 된다
- 새벽 실행이라 모든 노선이 `flag = "PASS"`이고 예측값이 비어 있었다(운행 종료 시간대). [확인 필요] 낮 시간대에 `predictTime1`(분)·`predictTimeSec1`(초)의 실제 값과 `flag` 값 종류를 다시 확인한다
- 정류소 하나에 22개 노선이 반환됐다 → 노선별 개별 조회(`getBusArrivalItemv2`) 없이 목록 조회 1회로 충분하다

### S4. 카카오 대중교통의 시각 정보, 장소 ID
- 대중교통 응답에는 **절대 시각이 없다.** `routes[].properties.totalTime`(초)와 구간별 `time`(초)만 있다(문서와 실측 일치). 실시간 버스 대기도 반영되지 않은 값으로 보인다 [확인 필요]
  - `baseline_arrival_at` = 검색 시각 + 기존 경로 `totalTime` (추정값임을 명시)
  - `recommended_arrival_at` = 버스 도착 예측 시각 + (후보 정류장 → 목적지 탑승·도보 소요). 후보 정류장이 카카오 경로에 없으면 후보 정류장에서 카카오 대중교통을 한 번 더 호출해야 한다 → **후보당 카카오 1회 추가**(일 1,000회 한도에 영향, 후보 수 제한 필요)
- 카카오 장소 검색(`/v2/local/search/keyword.json`)은 `documents[].id`(예: "9894681")를 준다 → `searches.dest_place_id`(text) 사용 가능

### ERD 반영
- `recommendations.route_id`: 매칭이 확인되어 **NOT NULL(text)**로 확정. 경기도 값은 숫자지만 stationId와 같이 text로 통일
- `bus_stops.mobile_no`: trim 후 text
- `searches.dest_place_id`: 카카오 장소 ID로 확정
- `baseline_arrival_at`·`recommended_arrival_at`: 추정값(카카오 소요시간 기반)으로 정의

---

## S5. 횡단보도 데이터 (부분)

파일: `spike/data/crosswalks/경기도_의왕시_횡단보도.csv` (9행)

| 항목 | 결과 |
|---|---|
| 인코딩 | UTF-8 (BOM 있음) |
| 컬럼 | 시도명, 시군구명, 도로명, 소재지도로명주소, 소재지지번주소, 횡단보도관리번호, 횡단보도종류, 자전거횡단도겸용여부, 고원식적용여부, 위도, 경도, 차로수, 횡단보도폭, 횡단보도연장, 보행자신호등유무, 보행자작동신호기유무, 음향신호기설치여부, 녹색신호시간, 적색신호시간, 교통섬유무, 보도턱낮춤여부, 점자블록유무, 집중조명시설유무, 관리기관명, 관리기관전화번호, 데이터기준일자 |
| 좌표 | 위도·경도 소수 표기(예: 37.358676, 126.965432). WGS84로 보이나 문서 확인은 못 함 [확인 필요] |
| 녹색·적색 신호시간 | **9행 모두 비어 있음**(보행자신호등유무는 모두 Y) |
| 횡단보도관리번호 | 2, 3, 4 … 작은 정수 → 지역별 번호로 보여 전국 단위로는 중복될 가능성이 높다 |
| 데이터기준일자 | 2025-07-10 |

### ERD 반영 (2026-11-06 개발자 결정)
- `crosswalks`: PK는 자체 id(bigserial), `UNIQUE(sigungu, manage_no)`
- 신호시간 결측: 평균 44초/개, 보수 66초/개(평균 + 절반). 상수는 config로 분리. 신호시간이 있으면 R²/(2C)와 평균 + R/2
- 추가 지역 CSV는 받는 대로 확인한다(S2/S4를 막지 않음)

### 추가 파일 (2026-11-06)
| 파일 | 행 | 인코딩 | 컬럼 | 신호시간 | 판단 |
|---|---|---|---|---|---|
| 경기도_의왕시_횡단보도.csv | 9 | UTF-8 BOM | 표준데이터 26개 컬럼 | 전부 비어 있음 | 위 표 참고 |
| 경기도 안산시_횡단보도위치정보_20241213.csv | 4,114 | **CP949** | 시도명, 시군구명, 위도, 경도, 데이터기준일자 **(5개뿐)** | **컬럼 없음** | 위치만 있음. 관리번호·신호등 유무도 없다 |
| 경기도_성남시_험프형_횡단보도_설치현황_20260611.csv | 60 | UTF-8 BOM | 연번, 설치장소, 주소, 설치연도 … | 컬럼 없음 | **좌표 없음**, 험프형(고원식)만. 사용 불가 |
| 수원시 | — | — | — | — | **파일 없음**(개발자 확인) |

- 시마다 파일 형식이 다르다(표준데이터 형식은 의왕시뿐). 인코딩도 섞여 있다.
- **받은 어떤 파일에도 신호시간 값이 없다.** 안산은 신호등 유무조차 없다.
- MVP 지역인 수원은 데이터가 아예 없다 → **공공데이터 기반 `crosswalks` 테이블은 MVP에서 쓸 수 없다.**

---

## S6. 카카오 도보 경로의 횡단보도 정보

스크립트: `spike/s6/walk-guidance.mjs` (원본 `spike/out/s6/`). 카카오 도보 5회 호출.

| 구간 | 거리 | 횡단보도 안내문 | 횡단보도 구간 거리·시간 |
|---|---|---|---|
| 아주대 → 아주대병원 정류장 건너편 | 523m | "아주대정문삼거리에서 **2개의** 횡단보도 이용" | 45m, 71초 |
| 수원시청역 → 수원시청 | 454m | "횡단보도 이용" | 35m, 62초 |
| 수원역 → 버스환승센터 | 217m | 없음 | — |
| 나혜석거리 → 수원시청 | 694m | "파리바게뜨까지 횡단보도 이용" | 24m, 51초 |
| 광교중앙역 → 경기도청 | 264m | "횡단보도 이용" | 29m, 56초 |

- **기획 문서 8-1의 "카카오 도보 응답에는 횡단보도 정보가 없다"는 실제 응답과 다르다.** 별도 필드는 없지만 `steps[].properties.guidance` 문장에 "횡단보도 이용", "N개의 횡단보도 이용"이 나온다. 해당 step에는 시작 좌표 `x, y`도 있다.
- 횡단보도 개수 파싱 규칙(안): `/(\d+)개의 횡단보도/` → N개, 그 외 `/횡단보도/` → 1개.
- 카카오가 횡단보도 구간에 **대기시간을 이미 넣는 것으로 보인다**: 다른 구간은 약 0.8초/m인데, 횡단보도 구간은 거리 대비 약 30~35초가 더 걸렸다(2개짜리 구간도 약 35초). [추정] 우리는 러닝 시간을 `거리 × 페이스`로 계산하고 카카오 time은 쓰지 않으므로 이중 계산은 없다.
- 한계
  - 신호등이 있는 횡단보도인지는 알 수 없다 → 모두 신호 있음으로 보고 44초를 적용한다(보수적).
  - 표본 5개뿐이다. "지하보도·육교"는 "계단이용"처럼 다른 문구로 나오는 것으로 보인다 [확인 필요].
  - 안내문 문구가 바뀌면 파싱이 깨진다 → 파싱 실패 시 0개로 처리하지 말고 로그를 남긴다.

### ERD 영향 (제안, 결정 필요)
- `crosswalks` 테이블: MVP에서 **제외** 제안. 수원 데이터와 신호시간이 없어서 위치 매칭을 해도 결국 모든 횡단보도에 44초 상수를 쓰게 된다. P3 신호 보정 때 데이터가 생기면 다시 넣는다.
- `recommendation_crosswalks`: 처음엔 카카오 step 기준으로 단순화를 제안했으나, v2.1(2026-11-09)에서 **테이블 자체를 뺐다.** 상수 대기라 `recommendations.crosswalk_count`와 합계로 충분하다
- 15m 매칭, PostGIS의 횡단보도 용도, 결정 9(crosswalks PK)는 필요 없어진다
