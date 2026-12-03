# AGENTS.md

이 저장소에서 작업하는 AI 코딩 에이전트와 개발자를 위한 지침이다.

## 프로젝트
- Run-Navigation: "뛰면 저 버스를 탈 수 있을까?"에 답하는 웹서비스
- 배포: https://run-navigation.vercel.app (master에 push하면 Vercel이 자동 배포)
- 화면: React 19 + TypeScript + Vite
- 서버: Supabase (Auth, PostgreSQL + RLS, Edge Functions)
- 외부 API: 카카오(장소 검색, 대중교통 경로, 지도), 경기도 버스(실시간 도착)

## 폴더
- `src/pages/` 화면, `src/components/` 공용 UI, `src/lib/` 순수 계산·유틸, `src/auth/` 로그인
- `supabase/functions/<이름>/` Edge Function (recommend, walk, arrival, delete-account)
- `supabase/functions/_shared/` 서버 공통 코드. 판단 로직은 `judge.ts`, 상수는 `config.ts`
- `supabase/migrations/` DB 스키마·RLS·RPC. 이미 적용된 파일은 고치지 말고 새 파일을 추가한다
- `docs/` 설계(ERD), API 검증 결과, 성능 측정 기록

## 명령
- 개발 서버: `npm run dev`
- 검증: `npm run build` (타입 검사 포함), `npm test` (화면·서버 공통 테스트), `npm run lint`
- DB 반영: `npx supabase db push` / 함수 배포: `npx supabase functions deploy <이름>`
- DB·함수 배포는 운영 환경에 바로 반영되므로 개발자 승인 후에만 실행한다

## 반드시 지킬 것
- **비밀값**: 카카오 REST 키, 경기도 키, service_role 키는 서버 환경변수에만 둔다. 화면 코드(`VITE_`)에는 공개용 키(anon, 카카오 JavaScript 키)만 쓴다. `.env.local`은 커밋하지 않는다
- **RLS**: 새 테이블은 RLS를 켜고 정책을 같이 만든다. 쓰기는 RPC나 Edge Function으로만 열어 둔다
- **판단 로직**: 계산은 화면과 분리된 순수 함수로 두고, 바꾸면 단위 테스트를 같이 고친다
- **서버 입력**: 화면에서 온 값은 Edge Function에서 다시 검증한다. 외부 API 오류 내용은 서버 로그에만 남기고 사용자에게는 일반 문구를 보낸다
- **중복 요청**: 기록을 남기는 요청은 `clientRequestId` 등으로 두 번 와도 한 번만 저장되게 한다
- **접근성**: 의미에 맞는 태그(button, label, h1~h3)를 쓰고, 입력칸과 버튼에 이름을 붙인다

## 작업 방식
- 먼저 계획을 보여 주고 승인을 받은 뒤 코드를 쓴다
- 기능 하나에 커밋 하나
- 버그는 증상이 아니라 원인을 찾아 공유 코드에서 한 번에 고친다

## 완료 기준
- `npm run build`, `npm test`, `npm run lint`가 모두 통과한다
- 화면 변경은 실제 브라우저에서 확인한다
- 성능에 영향이 있는 변경은 Lighthouse로 전후를 비교해 `docs/perf.md`에 남긴다
