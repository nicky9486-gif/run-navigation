// 경기도 정류소·도착정보·노선 응답 해석 (스파이크 S2·S3). 호출은 clients.ts
import { STATION_MATCH_MAX_M } from './config.ts'
import { distanceM } from './geo.ts'

type Point = [number, number]

/** msgBody 안의 첫 배열을 꺼낸다. 결과가 1건이면 객체로 오는 경우도 있다 */
export function listFrom(body: unknown): Record<string, unknown>[] {
  const msgBody = (body as { response?: { msgBody?: Record<string, unknown> } })?.response?.msgBody
  if (!msgBody) return []
  for (const value of Object.values(msgBody)) {
    if (Array.isArray(value)) return value as Record<string, unknown>[]
    if (value && typeof value === 'object') return [value as Record<string, unknown>]
  }
  return []
}

export interface Station {
  stationId: string
  name: string
  mobileNo: string | null
  region: string | null
  point: Point
}

export function parseStations(list: Record<string, unknown>[]): Station[] {
  return list
    .map((s) => ({
      stationId: String(s.stationId ?? ''),
      name: String(s.stationName ?? ''),
      // mobileNo는 앞에 공백이 붙어 온다 (S3)
      mobileNo: s.mobileNo == null || String(s.mobileNo).trim() === '' ? null : String(s.mobileNo).trim(),
      region: s.regionName == null ? null : String(s.regionName),
      point: [Number(s.x), Number(s.y)] as Point,
    }))
    .filter((s) => s.stationId && Number.isFinite(s.point[0]) && Number.isFinite(s.point[1]))
}

export interface Arrival {
  routeId: string
  /** API는 숫자와 문자열을 섞어 보낸다 → 항상 문자열 (S3) */
  routeName: string
  staOrder: number
  /** 경기도 노선 유형 코드. 11 직행좌석·14 광역급행 = 빨간 버스 */
  routeType: number
  /** 첫 번째 버스 도착까지 초. 비어 있으면(운행 종료 등) null → 후보에서 제외 (감사 2) */
  predictSec: number | null
  /** 두 번째 버스 도착까지 초 (첫 버스를 못 탈 때) */
  predictSec2: number | null
}

const toSec = (v: unknown) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v))

export function parseArrivals(list: Record<string, unknown>[]): Arrival[] {
  return list.map((a) => ({
    routeId: String(a.routeId ?? ''),
    routeName: String(a.routeName ?? '').trim(),
    staOrder: Number(a.staOrder),
    routeType: Number(a.routeTypeCd),
    predictSec: toSec(a.predictTimeSec1),
    predictSec2: toSec(a.predictTimeSec2),
  }))
}

export interface RouteStation extends Station {
  seq: number
}

export function parseRouteStations(list: Record<string, unknown>[]): RouteStation[] {
  const seqById = new Map(list.map((s) => [String(s.stationId ?? ''), Number(s.stationSeq)]))
  return parseStations(list)
    .map((s) => ({ ...s, seq: seqById.get(s.stationId) ?? NaN }))
    .filter((s) => Number.isFinite(s.seq))
    .sort((a, b) => a.seq - b.seq)
}

const normName = (s: string) => s.replace(/\s+/g, '').replace(/\([^)]*\)/g, '').replace(/[.·-]/g, '')

/**
 * 카카오 정류장 이름 + 좌표에 맞는 경기도 정류소. 같은 이름이 길 양쪽에 있어 반드시 거리로 고른다 (S2).
 * 이름이 맞는 정류소가 STATION_MATCH_MAX_M 안에 없으면 null
 */
export function matchStation<T extends Station>(name: string, point: Point, stations: T[]): T | null {
  const target = normName(name)
  const named = stations.filter((s) => {
    const n = normName(s.name)
    return n === target || n.includes(target) || target.includes(n)
  })
  let best: T | null = null
  let bestDist = Infinity
  for (const s of named) {
    const d = distanceM(point, s.point)
    if (d < bestDist) {
      best = s
      bestDist = d
    }
  }
  return bestDist <= STATION_MATCH_MAX_M ? best : null
}
