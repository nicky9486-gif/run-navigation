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
  crosswalkCount: number
}

/** 안내문 한 줄의 횡단보도 개수: "2개의 횡단보도 이용" → 2, "횡단보도 이용" → 1 (스파이크 S6) */
export function crosswalksIn(guidance: string): number {
  const many = guidance.match(/(\d+)\s*개의\s*횡단보도/)
  if (many) return Number(many[1])
  return guidance.includes('횡단보도') ? 1 : 0
}

export function parseWalk(body: unknown): WalkSummary | null {
  const route = (body as { route?: { properties?: { totalDistance?: number }; legs?: { steps?: KakaoStep[] }[] } })?.route
  const distanceM = route?.properties?.totalDistance
  if (typeof distanceM !== 'number') return null
  const guidances = (route?.legs ?? []).flatMap((leg) => leg.steps ?? []).map((s) => s.properties?.guidance ?? '')
  return { distanceM, crosswalkCount: guidances.reduce((sum, g) => sum + crosswalksIn(g), 0) }
}
