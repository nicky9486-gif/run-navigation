// 추천 판단 상수 (docs/erd.md 결정 8, 3절). 실측값이 생기면 여기만 바꾸고 ALGO_VERSION을 올린다.
export const ALGO_VERSION = 'v3'
export const CROSSWALK_MEAN_SEC = 44
export const CROSSWALK_CONSERVATIVE_SEC = 66
export const SAFETY_BUFFER_SEC = 60
// 뛰어갈 정류장 범위(직선). 1.5km → 2.5km (2026-11-13: 2.3km 떨어진 빨간 버스 정류장도 보려고)
export const CANDIDATE_RADIUS_M = 2500
// 후보마다 카카오 도보 + 경기도 도착정보를 1회씩 부르므로 개수를 제한한다 (카카오 일 1,000회)
export const MAX_CANDIDATES = 6
// 정류소 이름이 같은 후보 중 이 거리 안에 있어야 같은 정류소로 본다 (스파이크 S2 실측 1~33m)
export const STATION_MATCH_MAX_M = 80
// 후보 노선이 목적지 이 거리 안을 지나면 갈아타지 않고 그대로 타고 가는 직행으로 본다 (v2)
export const DIRECT_DEST_MAX_M = 500
// 직행 구간 버스 소요 추정용 평균 속도. 1007 우만동4단지→석촌호수 노선거리 29.2km를 카카오가 69분으로 안내(2026-11-13 실측)
export const BUS_AVG_KMH = 25
// 내린 정류장에서 목적지까지 걷는 시간: 직선거리 1m당 1초 (우회 1.3배 ÷ 보행 1.3m/s)
export const FINAL_WALK_SEC_PER_M = 1
