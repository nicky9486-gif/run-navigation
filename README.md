# Run-Navigation

**뛰면 저 버스를 탈 수 있을까?**
내 러닝 페이스와 실시간 버스 도착 정보를 비교해서, 정류장까지 뛰면 더 빨리 가는 버스가 있는지 알려 주는 웹서비스입니다.

- 서비스: https://run-navigation.vercel.app
- 지역: 경기도 버스 실시간 도착 정보를 쓰는 지역 (수원 등)

## 주요 기능
- **러닝 환승 추천**: 출발지와 도착지를 넣으면 뛰어서 잡을 수 있는 정류장과 버스를 골라 줍니다. 필요한 페이스, 여유 시간, 도착 시각을 함께 보여 줍니다
- **안 될 때는 솔직하게**: 사람이 낼 수 없는 페이스가 필요하면 "지금은 뛰어도 더 빠른 버스가 없어요"라고 알려 주고 일반 대중교통 경로를 안내합니다
- **대중교통 경로 목록과 지도**: 실시간 버스 도착을 반영해 실제 도착 시각 순으로 정렬합니다
- **뛰는 동안**: 버스 도착까지 카운트다운 → 정류장 도착 버튼 → 탑승 결과 보고
- **로그인**: 처음 접속하면 익명으로 바로 사용하고, 카카오·구글·이메일로 가입하면 그동안의 기록을 그대로 이어받습니다
- **페이스 설정**: 평소 페이스와 전력 페이스. 입력 전에는 연령·성별 평균 페이스를 씁니다
- **내 정보**: 비밀번호 변경, 회원 탈퇴
- **관리자 KPI 대시보드**: 탑승 성공률, ETA 오차, 결과 보고율, 활성 사용자, 재방문율
- **문의**: 카카오톡 채널 상담

## 저장소 구성 (클라이언트 + 서버)
클라이언트와 서버가 한 저장소에 있습니다. 서버는 별도 서버 프로그램 대신 Supabase를 사용합니다.

| 구분 | 위치 | 설명 |
|---|---|---|
| 클라이언트 | `src/` | React 화면. Vercel로 배포 |
| 서버 (API) | `supabase/functions/` | Edge Functions: `recommend`(환승 추천), `walk`(도보·러닝 경로), `arrival`(실시간 도착), `delete-account`(회원 탈퇴) |
| 서버 (공통 로직) | `supabase/functions/_shared/` | 판단 로직 `judge.ts`, 외부 API 연동, 요청 제한, CORS |
| 서버 (DB) | `supabase/migrations/` | 테이블 9개, RLS 정책, RPC 함수 |
| 문서 | `docs/` | ERD, API 검증 결과, 사용자 흐름, 성능 측정 기록 |

## 구조
```
[브라우저: React]
      │  Supabase Auth 토큰
      ▼
[Supabase Edge Functions] ──▶ 카카오 API (장소 검색, 대중교통 경로)
      │                    └─▶ 경기도 버스 API (실시간 도착)
      ▼
[PostgreSQL + RLS]
```
외부 API 키는 서버 환경변수에만 있고, 화면은 서버 함수만 호출합니다.

## 판단 방법
```
쓸 수 있는 시간 = 버스 도착까지 남은 시간 − 1분(여유) − 횡단보도 수 × 66초(보수적 신호 대기)
필요 페이스     = 쓸 수 있는 시간 ÷ 정류장까지 거리
필요 페이스가 내 페이스보다 느리면 → 탈 수 있음
```
화면과 분리된 순수 함수(`supabase/functions/_shared/judge.ts`)로 만들고 단위 테스트로 검증합니다.

## 기술 스택
- 화면: React 19, TypeScript, Vite, React Router, 카카오 지도 SDK
- 서버: Supabase (Auth, PostgreSQL, Row Level Security, Edge Functions / Deno)
- 보안: Cloudflare Turnstile
- 배포: Vercel (GitHub master에 push하면 자동 배포)
- 테스트·검사: Vitest, oxlint, Lighthouse

## 보안
| 위험 | 대응 |
|---|---|
| 다른 사용자의 기록 조회 | 9개 테이블 전부 RLS: 본인 기록만 조회 |
| 봇의 계정 대량 생성 | Turnstile 봇 확인 (익명 접속·가입·로그인) |
| 검색 폭주로 인한 API 비용 | 계정당 검색 1분 10회 · 1시간 60회 제한 |
| 다른 사이트에서 서버 호출 | CORS 허용 목록 |
| 관리자 기능 무단 사용 | DB 함수 안에서 관리자 여부 확인 |
| 오류 메시지로 내부 정보 노출 | 외부 API 오류는 서버 로그에만 기록 |
| 같은 요청의 반복 전송 | 요청마다 고유 번호를 붙여 한 번만 저장 |
| 기록 조작 | 추천된 경로로만 달리기 시작 가능 |

## 성능
Lighthouse 기준 (자세한 기록: [docs/perf.md](docs/perf.md))
- 홈 성능 점수 92 → 99 (글꼴 비동기 로딩, 화면별 코드 분할)
- 모바일 첫 방문 멈춤 시간(TBT) 약 80% 감소
- SEO 100: 메타데이터, robots.txt, sitemap.xml, 구조화 데이터(JSON-LD), llms.txt

## KPI
- 목표: ETA 오차 ±10% 이내, 버스 탑승 성공률 80% 이상
- ETA 오차율 = |실제 소요 시간 − 예측 소요 시간| ÷ 예측 소요 시간
  - 도착 버튼을 바로 누르거나 한참 뒤에 누른 기록(예측의 30% 미만 또는 3배 초과)은 제외
- 탑승 성공률 = 탑승 성공 수 ÷ 탑승 결과 보고 수

## 로컬 실행
```bash
npm install
cp .env.example .env.local   # 값 채우기
npm run dev                  # http://localhost:5180
```

`.env.local`에 필요한 값 (화면용 공개 키만)
| 이름 | 설명 |
|---|---|
| `VITE_SUPABASE_URL` | Supabase 프로젝트 URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase 공개(anon) 키 |
| `VITE_KAKAO_JS_KEY` | 카카오 JavaScript 키 (등록한 도메인에서만 동작) |

서버 함수가 쓰는 카카오 REST 키, 경기도 버스 API 키는 Supabase 프로젝트의 Edge Function 환경변수에만 넣습니다. 저장소에는 올리지 않습니다.

## 검증 명령
```bash
npm run build   # 타입 검사 + 빌드
npm test        # 단위 테스트 (화면·서버 공통)
npm run lint    # oxlint
```

## 배포
- 화면: GitHub master에 push → Vercel 자동 배포
- DB: `npx supabase db push`
- 서버 함수: `npx supabase functions deploy <함수 이름>`

## 문서
- [ERD와 RLS 설계](docs/erd.md)
- [외부 API 검증 결과](docs/spike.md)
- [사용자 흐름](docs/user-flow.md)
- [성능 측정 기록](docs/perf.md)
- [저장소 지침](AGENTS.md)
