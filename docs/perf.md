# 성능 측정 기록

교수님 요구: Paint·렌더링 성능 최적화, 개선 전후 수치를 남긴다.

## 측정 방법
- Lighthouse 12.8.2, 기본 모바일 설정(Moto G 계열 에뮬레이션, 느린 4G·CPU 4배 감속), Chrome headless
- 대상: 프로덕션 빌드(`npm run build` → `vite preview`, http://localhost:4180/) 홈 화면
- 원본 JSON은 `docs/perf/*.json` (용량이 커서 git에 올리지 않는다)
- 한계: 4180 포트는 카카오 JS 도메인에 등록하지 않아 지도 타일은 측정에 들어가지 않았다. 배포 후 실제 주소로 다시 잰다.

## 2026-11-12 홈 화면

| 지표 | 개선 전 | 개선 후 |
|---|---|---|
| Performance 점수 | 92 | **99** |
| Accessibility | 100 | 100 |
| Best Practices | 100 | 100 |
| SEO | 91 | **100** |
| First Contentful Paint | 2.6 s | **1.7 s** |
| Largest Contentful Paint | 2.6 s | **1.8 s** |
| Total Blocking Time | 140 ms | **10 ms** |
| Time to Interactive | 4.5 s | **2.4 s** |
| Cumulative Layout Shift | 0 | 0.019 |
| 첫 JS 번들 | 547 KB (gzip 158 KB) | **451 KB (gzip 131 KB)** |

## 무엇을 바꿨나
1. **글꼴 비동기 로딩**: Google Fonts CSS가 첫 화면 그리기를 막고 있었다(Lighthouse 추정 1,050 ms). `preload` + `onload`로 바꿔 시스템 글꼴로 먼저 그리고 글꼴이 오면 바꾼다. 대가로 CLS가 0 → 0.019(좋음 기준 0.1 이하).
2. **화면별 코드 분할**: 모든 화면이 한 번들에 있었다. 홈만 바로 싣고 나머지 11개 화면은 `React.lazy`로 들어갈 때 불러온다.
3. **robots.txt 추가**: 없던 파일이 SPA 폴백(HTML)으로 응답돼 "robots.txt is not valid"로 SEO 감점.
4. 지도 SDK는 처음부터 화면이 그려진 뒤 불러오고(개발 5), 카카오 지도 컨테이너 크기가 바뀌면 다시 맞춘다.

## 남은 개선 여지
- 첫 번들의 대부분은 supabase-js(인증)와 React다. 앱 시작 때 익명 세션이 필요해서 지금은 나누지 않는다.

## 2026-11-12 배포 주소 (https://run-navigation.vercel.app/)

| 지표 | 값 |
|---|---|
| Performance / Accessibility / Best Practices / SEO | 99 / 100 / 100 / 100 |
| FCP · LCP | 1.6 s · 1.6 s |
| TBT · CLS | 10 ms · 0.019 |
| Time to Interactive | 3.0 s |

같은 Lighthouse 모바일 설정. 이때는 카카오 JS 도메인에 배포 주소를 등록하기 전이라 지도 SDK가 거부되어 지도 타일이 측정에 들어가지 않았다. 등록 후 다시 잰다.
