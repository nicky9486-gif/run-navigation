// 카카오 대중교통·도보 경로 응답 해석 (스파이크 S2·S4·S6). 호출은 clients.ts
type Point = [number, number]

interface KakaoStep {
  properties?: {
    type?: string
    time?: number
    distance?: number
    guidance?: string
    stops?: { name?: string }[]
    vehicles?: { name?: string | number }[]
  }
  path?: { points?: Point[] }
}

export interface BusLeg {
  boardName: string
  boardPoint: Point
  alightName: string
  /** 같은 구간을 가는 노선 번호들 (문자열) */
  routeNames: string[]
  /** 버스에 탄 뒤부터 목적지까지 걸리는 시간(초) */
  afterBoardingSec: number
}

export interface TransitSummary {
  /** 가장 빠른 기존 경로 소요(초) */
  baselineSec: number | null
  busLegs: BusLeg[]
}

/** 경로마다 첫 버스 구간을 뽑는다. 같은 정류장·같은 노선 조합은 한 번만 */
export function parseTransit(body: unknown): TransitSummary {
  const routes = ((body as { routes?: { properties?: { totalTime?: number }; steps?: KakaoStep[] }[] })?.routes) ?? []
  const times = routes.map((r) => r.properties?.totalTime).filter((t): t is number => typeof t === 'number')
  const busLegs: BusLeg[] = []
  const seen = new Set<string>()
  for (const route of routes) {
    const steps = route.steps ?? []
    const index = steps.findIndex((s) => s.properties?.type === 'BUS')
    if (index < 0) continue
    const step = steps[index]
    const boardPoint = step.path?.points?.[0]
    const stops = step.properties?.stops ?? []
    const boardName = stops[0]?.name
    const alightName = stops.at(-1)?.name
    const routeNames = (step.properties?.vehicles ?? []).map((v) => String(v.name ?? '').trim()).filter(Boolean)
    if (!boardPoint || !boardName || !alightName || routeNames.length === 0) continue
    const key = `${boardName}|${routeNames.join(',')}`
    if (seen.has(key)) continue
    seen.add(key)
    const afterBoardingSec = steps.slice(index).reduce((sum, s) => sum + (s.properties?.time ?? 0), 0)
    busLegs.push({ boardName, boardPoint, alightName, routeNames, afterBoardingSec })
  }
  return { baselineSec: times.length ? Math.min(...times) : null, busLegs }
}

export interface WalkSummary {
  distanceM: number
  /** 카카오가 계산한 도보 시간(초, 횡단보도 대기 일부 포함 추정, S6) */
  timeSec: number
  crosswalkCount: number
  /** 지도에 그릴 경로 [경도, 위도]. 점이 많으면 고르게 줄인다 */
  path: Point[]
}

const MAX_PATH_POINTS = 200

/** 경로 점을 처음·끝을 지키며 최대 max개로 고르게 줄이고 소수 6자리(약 10cm)로 반올림 */
export function thinPath(points: Point[], max = MAX_PATH_POINTS): Point[] {
  const round = ([x, y]: Point): Point => [Math.round(x * 1e6) / 1e6, Math.round(y * 1e6) / 1e6]
  if (points.length <= max) return points.map(round)
  const step = (points.length - 1) / (max - 1)
  return Array.from({ length: max }, (_, i) => round(points[Math.round(i * step)]))
}

/** 안내문 한 줄의 횡단보도 개수: "2개의 횡단보도 이용" → 2, "횡단보도 이용" → 1 (스파이크 S6) */
export function crosswalksIn(guidance: string): number {
  const many = guidance.match(/(\d+)\s*개의\s*횡단보도/)
  if (many) return Number(many[1])
  return guidance.includes('횡단보도') ? 1 : 0
}

export function parseWalk(body: unknown): WalkSummary | null {
  const b = body as { status?: string; route?: { properties?: { totalDistance?: number; totalTime?: number }; legs?: { steps?: KakaoStep[] }[] } }
  // 너무 먼 경로(TOO_FAR_AWAY) 등은 상태가 OK가 아니거나 거리가 0으로 온다
  if (b?.status !== undefined && b.status !== 'OK') return null
  const route = b?.route
  const distanceM = route?.properties?.totalDistance
  if (typeof distanceM !== 'number' || distanceM <= 0) return null
  const steps = (route?.legs ?? []).flatMap((leg) => leg.steps ?? [])
  const guidances = steps.map((s) => s.properties?.guidance ?? '')
  return {
    distanceM,
    timeSec: route?.properties?.totalTime ?? 0,
    crosswalkCount: guidances.reduce((sum, g) => sum + crosswalksIn(g), 0),
    path: thinPath(steps.flatMap((s) => s.path?.points ?? [])),
  }
}
