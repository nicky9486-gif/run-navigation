// 카카오 대중교통·도보 경로 응답 해석 (스파이크 S2·S4·S6). 호출은 clients.ts
type Point = [number, number]

interface KakaoStep {
  properties?: {
    type?: string
    time?: number
    distance?: number
    guidance?: string
    stops?: { name?: string }[]
    vehicles?: { name?: string | number; type?: string }[]
  }
  path?: { points?: Point[] }
}

interface KakaoRoute {
  properties?: { totalTime?: number; transfers?: number; fare?: { value?: number } }
  steps?: KakaoStep[]
}

export interface BusLeg {
  boardName: string
  boardPoint: Point
  alightName: string
  /** 같은 구간을 가는 노선 번호들 (문자열) */
  routeNames: string[]
  /** 이 버스에 탄 뒤부터 목적지까지 걸리는 시간(초). 갈아탄 뒤 구간까지 포함 */
  afterBoardingSec: number
  /** 이 버스 구간만의 시간(초) */
  rideSec: number
}

/** 화면에 보여줄 경로 한 구간 */
export interface RouteLeg {
  type: 'BUS' | 'SUBWAY' | 'WALK'
  /** 노선 번호나 지하철 노선명. 도보는 빈 배열 */
  names: string[]
  /** 버스 종류 (일반·좌석·직행좌석·광역·마을 등, 카카오 표기 그대로) */
  busType: string | null
  from: string
  to: string
  sec: number
  stopCount: number
  /** 지도에 그릴 선 [경도, 위도] (구간당 최대 40점) */
  path: Point[]
}

/** 화면에 보여줄 대중교통 경로 하나 */
export interface RouteOption {
  totalSec: number
  fare: number | null
  transfers: number
  walkSec: number
  legs: RouteLeg[]
}

export interface TransitSummary {
  /** 가장 빠른 기존 경로 소요(초) */
  baselineSec: number | null
  busLegs: BusLeg[]
  /** 소요시간 순 경로 목록 */
  options: RouteOption[]
}

// 경로 15개 × 구간마다 선을 보내므로 응답이 커지지 않게 구간당 점 수를 줄인다
const LEG_PATH_POINTS = 40

const LEG_TYPE: Record<string, RouteLeg['type']> = { BUS: 'BUS', SUBWAY: 'SUBWAY', WALKING: 'WALK' }

function toOption(route: KakaoRoute): RouteOption | null {
  const totalSec = route.properties?.totalTime
  if (typeof totalSec !== 'number') return null
  const legs: RouteLeg[] = (route.steps ?? []).flatMap((step) => {
    const p = step.properties ?? {}
    const type = LEG_TYPE[p.type ?? '']
    if (!type) return []
    const vehicles = p.vehicles ?? []
    const stops = p.stops ?? []
    return [{
      type,
      // 같은 번호가 두 번 오기도 해서(예: 1112/1112) 한 번만 둔다
      names: [...new Set(vehicles.map((v) => String(v.name ?? '').trim()).filter(Boolean))],
      busType: type === 'BUS' ? (vehicles[0]?.type ?? null) : null,
      from: stops[0]?.name ?? '',
      to: stops.at(-1)?.name ?? '',
      sec: p.time ?? 0,
      stopCount: Math.max(stops.length - 1, 0),
      path: thinPath(step.path?.points ?? [], LEG_PATH_POINTS),
    }]
  })
  return {
    totalSec,
    fare: route.properties?.fare?.value ?? null,
    transfers: route.properties?.transfers ?? 0,
    walkSec: legs.filter((l) => l.type === 'WALK').reduce((sum, l) => sum + l.sec, 0),
    legs,
  }
}

/**
 * 경로의 모든 버스 구간을 뽑는다(같은 정류장·같은 노선 조합은 한 번만).
 * 첫 버스만이 아니라 환승해서 타는 버스(예: 마을버스 → 빨간 버스)도 넣어야
 * "그 정류장까지 바로 뛰어가서 타기"를 후보로 볼 수 있다. 너무 먼 정류장은 호출하는 쪽이 거른다.
 */
export function parseTransit(body: unknown): TransitSummary {
  const routes = ((body as { routes?: KakaoRoute[] })?.routes) ?? []
  const options = routes.map(toOption).filter((o): o is RouteOption => o !== null).sort((a, b) => a.totalSec - b.totalSec)
  const busLegs: BusLeg[] = []
  const seen = new Set<string>()
  for (const route of routes) {
    const steps = route.steps ?? []
    steps.forEach((step, index) => {
      if (step.properties?.type !== 'BUS') return
      const boardPoint = step.path?.points?.[0]
      const stops = step.properties?.stops ?? []
      const boardName = stops[0]?.name
      const alightName = stops.at(-1)?.name
      const routeNames = [...new Set((step.properties?.vehicles ?? []).map((v) => String(v.name ?? '').trim()).filter(Boolean))]
      if (!boardPoint || !boardName || !alightName || routeNames.length === 0) return
      const key = `${boardName}|${routeNames.join(',')}`
      if (seen.has(key)) return
      seen.add(key)
      const afterBoardingSec = steps.slice(index).reduce((sum, s) => sum + (s.properties?.time ?? 0), 0)
      busLegs.push({ boardName, boardPoint, alightName, routeNames, afterBoardingSec, rideSec: step.properties?.time ?? 0 })
    })
  }
  return { baselineSec: options[0]?.totalSec ?? null, busLegs, options }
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

/** 실시간 도착을 반영한 경로 (목록 정렬·비교 기준) */
export interface LiveRouteOption extends RouteOption {
  /** 지금부터 목적지 도착까지(초): 첫 정류장까지 이동 + 탈 수 있는 버스까지 대기 + 이동 */
  etaSec: number
  /** 탈 수 있는 첫 버스까지 남은 시간(초). 실시간 정보가 없으면 null (시간표 기준) */
  waitSec: number | null
  /** 그 버스 번호 */
  liveBus: string | null
}

/**
 * 카카오 소요시간(totalSec)은 버스를 기다리는 시간이 빠져 있다. 46분 뒤에 오는 버스 경로가
 * 1분 뒤에 오는 버스 경로보다 위에 오지 않게, 첫 정류장까지 가는 동안 놓치지 않는 가장 빠른 버스를 기다린 뒤 출발한다고 보고 계산한다.
 * approachSec: 카카오가 출발 도보를 주지 않았을 때 쓸 첫 정류장까지 걷는 시간 추정
 * predicts: 첫 정류장에서 이 경로 노선들의 도착 예측(초, 첫·두 번째 버스)
 */
export function liveEta(option: RouteOption, approachSec: number, predicts: { routeName: string; sec: number }[]): LiveRouteOption {
  const firstRide = option.legs.findIndex((l) => l.type !== 'WALK')
  const preWalk = option.legs.slice(0, Math.max(firstRide, 0)).reduce((sum, l) => sum + l.sec, 0)
  const reachSec = preWalk > 0 ? preWalk : approachSec
  const restSec = option.totalSec - preWalk
  const catchable = option.legs[firstRide]?.type === 'BUS' ? predicts.filter((p) => p.sec >= reachSec).sort((a, b) => a.sec - b.sec)[0] : undefined
  if (!catchable) return { ...option, etaSec: reachSec + restSec, waitSec: null, liveBus: null }
  return { ...option, etaSec: catchable.sec + restSec, waitSec: catchable.sec, liveBus: catchable.routeName }
}

/**
 * 경로 목록 순서: 언제 올지 확인된 경로(실시간 버스, 또는 지하철로 시작)를 실제 도착 순으로 먼저,
 * 버스로 시작하는데 실시간 정보가 없는 경로(시외버스·운행 정보 없음)는 뒤로. 대기 0분으로 계산돼 맨 위에 오는 것을 막는다
 */
export function compareLive(a: LiveRouteOption, b: LiveRouteOption): number {
  const unknown = (o: LiveRouteOption) => Number(o.waitSec === null && o.legs.find((l) => l.type !== 'WALK')?.type === 'BUS')
  return unknown(a) - unknown(b) || a.etaSec - b.etaSec
}
