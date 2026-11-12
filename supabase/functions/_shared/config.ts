// 추천 판단 상수 (docs/erd.md 결정 8, 3절). 실측값이 생기면 여기만 바꾸고 ALGO_VERSION을 올린다.
export const ALGO_VERSION = 'v1'
export const CROSSWALK_MEAN_SEC = 44
export const CROSSWALK_CONSERVATIVE_SEC = 66
export const SAFETY_BUFFER_SEC = 60
export const CANDIDATE_RADIUS_M = 1500
// 후보마다 카카오 도보 + 경기도 도착정보를 1회씩 부르므로 개수를 제한한다 (카카오 일 1,000회)
export const MAX_CANDIDATES = 4
// 정류소 이름이 같은 후보 중 이 거리 안에 있어야 같은 정류소로 본다 (스파이크 S2 실측 1~33m)
export const STATION_MATCH_MAX_M = 80
