import type { RouteLeg, RouteOption } from '../../supabase/functions/_shared/kakao.ts'
import type { MapLine } from '../components/KakaoMap'

// 버스 색은 수도권 표기 관례: 빨강 직행·광역, 파랑 간선·좌석, 초록 일반·지선·마을
const RED = new Set(['직행', '광역', '급행'])
const BLUE = new Set(['간선', '좌석'])
export const LEG_COLOR = { red: '#d7263d', blue: '#1d4ed8', green: '#15803d', subway: '#4b5563', walk: '#6b7280' }
export type LegTone = keyof typeof LEG_COLOR

export function legTone(leg: RouteLeg): LegTone {
  if (leg.type === 'WALK') return 'walk'
  if (leg.type === 'SUBWAY') return 'subway'
  if (leg.busType && RED.has(leg.busType)) return 'red'
  if (leg.busType && BLUE.has(leg.busType)) return 'blue'
  return 'green'
}

/** 고른 경로를 지도 선으로. 카카오는 출발지→첫 정류장, 마지막 정류장→목적지 도보를 빼고 줄 때가 있어 점선으로 잇는다 */
export function routeLines(route: RouteOption, origin: [number, number], dest: [number, number]): MapLine[] {
  const lines: MapLine[] = route.legs.filter((l) => l.path.length > 1).map((l) => ({ points: l.path, color: LEG_COLOR[legTone(l)], dashed: l.type === 'WALK' }))
  const first = route.legs.find((l) => l.path.length)?.path[0]
  const last = route.legs.findLast((l) => l.path.length)?.path.at(-1)
  if (first) lines.unshift({ points: [origin, first], color: LEG_COLOR.walk, dashed: true })
  if (last) lines.push({ points: [last, dest], color: LEG_COLOR.walk, dashed: true })
  return lines
}

/** 고른 경로에서 타는 정류장들 (지도 마커용) */
export function boardingStops(route: RouteOption): { lat: number; lng: number; title: string }[] {
  return route.legs
    .filter((l) => l.type !== 'WALK' && l.path.length)
    .map((l) => ({ lng: l.path[0][0], lat: l.path[0][1], title: `${l.from} 승차 (${l.type === 'SUBWAY' ? l.names[0] : l.names.join(', ')})` }))
}
