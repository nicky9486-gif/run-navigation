// 러닝 환승 추천 (docs/erd.md 시나리오 1·4·6, docs/spike.md S2~S6)
// POST { clientRequestId, origin:{lat,lng}, dest:{lat,lng,name,placeId?}, judgeMode?:'normal'|'sprint', searchId? }
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.115.0'
import { chooseBest, directAlight, pickCandidates, rideFraction, rideSecAlong } from '../_shared/candidates.ts'
import { ggArrivalItem, ggArrivals, ggRouteStations, ggStationsAround, kakaoTransit, kakaoWalk, UpstreamError } from '../_shared/clients.ts'
import { ALGO_VERSION, CANDIDATE_RADIUS_M, FINAL_WALK_SEC_PER_M, MAX_CANDIDATES, SAFETY_BUFFER_SEC } from '../_shared/config.ts'
import { distanceM } from '../_shared/geo.ts'
import { listFrom, matchStation, parseArrivals, parseRouteStations, parseStations, type Arrival, type RouteStation, type Station } from '../_shared/gyeonggi.ts'
import { authenticate, claimSearch, CORS, fail, json, parseRouteRequest, UUID, type RouteRequest, serve } from '../_shared/http.ts'
import { judge, type Judgement } from '../_shared/judge.ts'
import { compareLive, liveEta, parseTransit, parseWalk, type BusLeg, type LiveRouteOption, type RouteOption } from '../_shared/kakao.ts'
import { pickDefaultPace, type DefaultPaceRow, type Gender } from '../_shared/pace.ts'
import { searchLimitReached } from '../_shared/rateLimit.ts'

type Point = [number, number]
type JudgeMode = 'normal' | 'sprint'

// 출발지에서 버스 노선을 최대 몇 개까지 따라가 볼지 (노선마다 경유정류소 API 1회)
const MAX_ROUTES = 3
// 카카오 경로의 탑승 정류장을 몇 곳까지 볼지 (정류장마다 주변정류소·도착정보 API 1회씩)
const MAX_BOARD_STATIONS = 4
// 빨간 버스(직행좌석·광역급행)는 카카오가 갈아타기용으로만 안내해도 목적지까지 바로 갈 수 있어 따로 더 본다
const EXPRESS_TYPES = new Set([11, 14])
const MAX_EXPRESS_ROUTES = 6
// 노선마다 볼 정류장 수 (후보마다 카카오 도보 API 1회)
const PER_ROUTE_CANDIDATES = 2
const SELECT = '*, bus_stops(name, lat, lng)'

interface Body extends RouteRequest {
  judgeMode: JudgeMode
  searchId: string | null
}

function parseBody(raw: unknown): Body | string {
  const base = parseRouteRequest(raw)
  if (typeof base === 'string') return base
  const b = raw as Record<string, unknown>
  const searchId = typeof b.searchId === 'string' && UUID.test(b.searchId) ? b.searchId : null
  return { ...base, judgeMode: b.judgeMode === 'sprint' ? 'sprint' : 'normal', searchId }
}

/** 전력 토글은 기존 검색을 다시 쓰고, 새 검색은 요청 키로 선점한다 */
async function searchFor(db: SupabaseClient, userId: string, body: Body): Promise<string | null> {
  if (!body.searchId) return claimSearch(db, userId, body, 'transfer')
  const { data } = await db.from('searches').select('id').eq('id', body.searchId).eq('user_id', userId).maybeSingle()
  return data?.id ?? null
}

async function loadJudgePace(db: SupabaseClient, userId: string, mode: JudgeMode) {
  const [pace, profile, defaults] = await Promise.all([
    db.from('pace_profiles').select('normal_sec_per_km, sprint_sec_per_km').eq('user_id', userId).maybeSingle(),
    db.from('profiles').select('birth_year, gender').eq('id', userId).maybeSingle(),
    db.from('default_paces').select('gender, min_age, max_age, normal_sec_per_km'),
  ])
  if (mode === 'sprint') {
    const sprint = pace.data?.sprint_sec_per_km
    return sprint ? { paceSec: sprint as number, source: 'user' as const } : null
  }
  if (pace.data?.normal_sec_per_km) return { paceSec: pace.data.normal_sec_per_km as number, source: 'user' as const }
  const sec = pickDefaultPace((defaults.data ?? []) as DefaultPaceRow[], (profile.data?.gender as Gender | null) ?? null, (profile.data?.birth_year as number | null) ?? null)
  return { paceSec: sec, source: 'default' as const }
}

type StationLookup = (name: string, point: Point) => Promise<{ station: Station; arrivals: Arrival[] } | null>

/** 정류장 이름·좌표 → 경기도 정류장과 실시간 도착. 같은 요청 안에서는 한 번만 부른다 */
function stationLookup(): StationLookup {
  const memo = new Map<string, Promise<{ station: Station; arrivals: Arrival[] } | null>>()
  return (name, point) => {
    const key = `${name}|${point[0].toFixed(4)},${point[1].toFixed(4)}`
    let hit = memo.get(key)
    if (!hit) {
      hit = (async () => {
        const station = matchStation(name, point, parseStations(listFrom(await ggStationsAround(point))))
        if (!station) return null
        return { station, arrivals: parseArrivals(listFrom(await ggArrivals(station.stationId))) }
      })()
      memo.set(key, hit)
    }
    return hit
  }
}

/** 경로 목록을 실제 도착(첫 버스 대기 포함) 순으로. 경기도 밖 정류장·지하철 시작 경로는 시간표 기준 */
async function rankRoutes(origin: Point, options: RouteOption[], lookup: StationLookup): Promise<LiveRouteOption[]> {
  const ranked = await Promise.all(
    options.map(async (o) => {
      const first = o.legs.find((l) => l.type !== 'WALK')
      const board = first?.path[0]
      const approachSec = board ? Math.round(distanceM(origin, board) * FINAL_WALK_SEC_PER_M) : 0
      if (first?.type !== 'BUS' || !board) return liveEta(o, approachSec, [])
      const found = await lookup(first.from, board).catch(() => null)
      const predicts = (found?.arrivals ?? [])
        .filter((a) => first.names.includes(a.routeName))
        .flatMap((a) => [a.predictSec, a.predictSec2].filter((sec): sec is number => sec !== null).map((sec) => ({ routeName: a.routeName, sec })))
      return liveEta(o, approachSec, predicts)
    }),
  )
  return ranked.sort(compareLive)
}

interface Candidate {
  station: RouteStation
  routeId: string
  routeName: string
  leg: BusLeg
  boardSeq: number
  alightSeq: number
  /** 탑승 정류장이면 이미 받은 도착 예측을 쓴다 */
  knownPredictSec: number | null | undefined
  /** 목적지 근처까지 그대로 가는 노선이면: 노선 정류장(소요 추정용)과 내린 뒤 걷는 시간 */
  direct: { stations: RouteStation[]; finalWalkSec: number } | null
}

/** 카카오 경로의 버스 구간(환승 뒤 구간 포함) 중 출발지 2.5km 안에서 타는 것 → 같은 노선의 2.5km 안 정류장들 */
async function collectCandidates(origin: Point, dest: Point, legs: BusLeg[], lookup: StationLookup): Promise<Candidate[]> {
  const routes: { leg: BusLeg; routeId: string; routeName: string; routeType: number; boardSeq: number; predictSec: number }[] = []
  const seenStations = new Set<string>()
  for (const leg of legs) {
    if (seenStations.size >= MAX_BOARD_STATIONS) break
    if (distanceM(origin, leg.boardPoint) > CANDIDATE_RADIUS_M) continue
    const found = await lookup(leg.boardName, leg.boardPoint)
    if (!found || seenStations.has(found.station.stationId)) continue
    seenStations.add(found.station.stationId)
    for (const a of found.arrivals) {
      // 운행 종료 등으로 예측값이 없으면 제외 (감사 2)
      if (a.predictSec !== null && leg.routeNames.includes(a.routeName)) {
        routes.push({ leg, routeId: a.routeId, routeName: a.routeName, routeType: a.routeType, boardSeq: a.staOrder, predictSec: a.predictSec })
      }
    }
  }
  // 예상 도착(버스 도착까지 + 탄 뒤 소요)이 빠른 노선부터 본다. 곧 오는 시내버스보다 조금 늦게 와도 멀리 빨리 가는 버스가 앞선다
  const ranked = routes.sort((a, b) => a.predictSec + a.leg.afterBoardingSec - (b.predictSec + b.leg.afterBoardingSec)).filter((r, i, all) => all.findIndex((x) => x.routeId === r.routeId) === i)
  const express = ranked.filter((r) => EXPRESS_TYPES.has(r.routeType)).slice(0, MAX_EXPRESS_ROUTES)
  const chosen = [...express, ...ranked.filter((r) => !express.includes(r)).slice(0, MAX_ROUTES)]

  const directFirst: Candidate[] = []
  const others: Candidate[] = []
  for (const route of chosen) {
    const stations = parseRouteStations(listFrom(await ggRouteStations(route.routeId)))
    // 카카오는 갈아타는 첫 버스로만 안내해도(예: 1007-1 → 우만동4단지) 그 노선이 목적지 근처까지 가면 그대로 타고 간다
    const nearDest = directAlight(stations, dest, route.boardSeq)
    const alight = nearDest ?? stations.find((s) => s.seq > route.boardSeq && matchStation(route.leg.alightName, s.point, [s]))
    if (!alight) continue
    const direct = nearDest ? { stations, finalWalkSec: Math.round(distanceM(nearDest.point, dest) * FINAL_WALK_SEC_PER_M) } : null
    for (const station of pickCandidates(stations, origin, route.boardSeq, alight.seq, undefined, PER_ROUTE_CANDIDATES)) {
      ;(direct ? directFirst : others).push({
        station,
        routeId: route.routeId,
        routeName: route.routeName,
        leg: route.leg,
        boardSeq: route.boardSeq,
        alightSeq: alight.seq,
        knownPredictSec: station.seq === route.boardSeq ? route.predictSec : undefined,
        direct,
      })
    }
  }
  // 목적지까지 바로 가는 노선을 먼저 평가한다 (외부 API 호출 수 제한 때문에 뒤쪽은 잘린다)
  return [...directFirst, ...others].slice(0, MAX_CANDIDATES)
}

async function predictAt(c: Candidate): Promise<number | null> {
  if (c.knownPredictSec !== undefined) return c.knownPredictSec
  const [arrival] = parseArrivals(listFrom(await ggArrivalItem(c.station.stationId, c.routeId, c.station.seq)))
  return arrival?.predictSec ?? null
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'POST only')

  const auth = await authenticate(req)
  if (!auth) return fail(401, 'unauthorized', 'sign in (anonymous is fine) first')
  const { userId, db } = auth

  const body = parseBody(await req.json().catch(() => null))
  if (typeof body === 'string') return fail(400, 'invalid_request', body)

  try {
    // 외부 API를 부르기 전에 사용자별 호출 제한부터 본다
    if (await searchLimitReached(db, userId)) return fail(429, 'rate_limited', 'too many requests, try again in a minute')
    const searchId = await searchFor(db, userId, body)
    if (!searchId) return fail(404, 'search_not_found', 'searchId does not belong to this user')

    const cached = await db.from('recommendations').select(SELECT).eq('search_id', searchId).eq('judge_mode', body.judgeMode).maybeSingle()
    // 경로 목록은 저장하지 않으므로 다시 불러올 때는 카카오 경로만 새로 받는다
    if (cached.data) {
      const stop = cached.data.bus_stops as { lat: number; lng: number } | null
      const [transitBody, walkBody] = await Promise.all([kakaoTransit(body.origin, body.dest), stop ? kakaoWalk(body.origin, [stop.lng, stop.lat]) : null])
      return json(200, { searchId, cached: true, recommendation: cached.data, routes: await rankRoutes(body.origin, parseTransit(transitBody).options, stationLookup()), runPath: parseWalk(walkBody)?.path ?? [] })
    }

    const pace = await loadJudgePace(db, userId, body.judgeMode)
    if (!pace) return fail(409, 'sprint_pace_missing', 'save a sprint pace first')

    const startedMs = Date.now()
    const transit = parseTransit(await kakaoTransit(body.origin, body.dest))
    const lookup = stationLookup()
    const candidates = await collectCandidates(body.origin, body.dest, transit.busLegs, lookup)
    const routes = await rankRoutes(body.origin, transit.options, lookup)
    // "뛰면 더 빠른지"는 기다리는 시간까지 더한 기존 경로의 실제 도착과 비교한다
    const baselineArrivalMs = routes.length ? startedMs + routes[0].etaSec * 1000 : null

    const evaluated: (Candidate & Judgement & { distanceM: number; busArrivalMs: number; recommendedArrivalMs: number; crosswalkCount: number; runPath: Point[] })[] = []
    for (const c of candidates) {
      const predictSec = await predictAt(c)
      if (predictSec === null) continue
      const walk = parseWalk(await kakaoWalk(body.origin, c.station.point))
      if (!walk) continue
      const busArrivalMs = startedMs + predictSec * 1000
      const j = judge({ secondsUntilBus: predictSec, distanceM: walk.distanceM, judgePaceSec: pace.paceSec, crosswalkCount: walk.crosswalkCount })
      const afterBoardingSec = c.direct
        ? rideSecAlong(c.direct.stations, c.station.seq, c.alightSeq) + c.direct.finalWalkSec
        : // 정류장 비율은 이 버스 구간에만 적용한다. 갈아탄 뒤 구간(예: 7000 → 우만동4단지 → 1007)은 줄지 않는다
          c.leg.afterBoardingSec - c.leg.rideSec + Math.round(c.leg.rideSec * rideFraction(c.boardSeq, c.station.seq, c.alightSeq))
      const recommendedArrivalMs = busArrivalMs + afterBoardingSec * 1000
      evaluated.push({ ...c, ...j, distanceM: walk.distanceM, crosswalkCount: walk.crosswalkCount, busArrivalMs, recommendedArrivalMs, runPath: walk.path })
    }

    const picked = chooseBest(evaluated, baselineArrivalMs)
    if (!picked) return json(200, { searchId, cached: false, recommendation: null, routes, reason: candidates.length ? 'no_live_arrivals' : 'no_bus_candidates' })
    const { best, recommended } = picked

    // 추천 행이 정류장을 참조하므로(FK) 먼저 정류장 캐시를 갱신한다
    const s = best.station
    const stop = await db.from('bus_stops').upsert(
      { station_id: s.stationId, name: s.name, mobile_no: s.mobileNo, lat: s.point[1], lng: s.point[0], region: s.region, updated_at: new Date().toISOString() },
      { onConflict: 'station_id' },
    )
    if (stop.error) throw stop.error

    const row = {
      user_id: userId,
      search_id: searchId,
      algo_version: ALGO_VERSION,
      origin_lat: body.origin[1],
      origin_lng: body.origin[0],
      dest_lat: body.dest[1],
      dest_lng: body.dest[0],
      dest_name: body.destName,
      station_id: s.stationId,
      route_id: best.routeId,
      route_name: best.routeName,
      // now() + predictTimeSec1 (감사 1: queryTime은 시간대가 없어 쓰지 않는다)
      bus_arrival_at: new Date(best.busArrivalMs).toISOString(),
      run_distance_m: Math.round(best.distanceM),
      pace_source: pace.source,
      judge_mode: body.judgeMode,
      judge_pace_sec: pace.paceSec,
      predicted_run_sec: best.predictedRunSec,
      crosswalk_count: best.crosswalkCount,
      expected_wait_sec: best.expectedWaitSec,
      conservative_wait_sec: best.conservativeWaitSec,
      safety_buffer_sec: SAFETY_BUFFER_SEC,
      required_pace_sec: best.requiredPaceSec,
      margin_sec: best.marginSec,
      baseline_arrival_at: baselineArrivalMs === null ? null : new Date(baselineArrivalMs).toISOString(),
      recommended_arrival_at: new Date(best.recommendedArrivalMs).toISOString(),
      is_recommended: recommended,
    }
    const saved = await db.from('recommendations').insert(row).select(SELECT).single()
    if (saved.error?.code === '23505') {
      // 같은 검색·같은 모드를 동시에 계산한 요청이 먼저 저장했다 → 그 결과를 쓴다
      const again = await db.from('recommendations').select(SELECT).eq('search_id', searchId).eq('judge_mode', body.judgeMode).single()
      return json(200, { searchId, cached: true, recommendation: again.data, routes, runPath: best.runPath })
    }
    if (saved.error) throw saved.error
    return json(200, { searchId, cached: false, recommendation: saved.data, routes, runPath: best.runPath, evaluatedCount: evaluated.length })
  } catch (e) {
    // 어느 외부 API가 어떻게 실패했는지는 서버 로그에만 남기고 사용자에게는 일반 문구만
    if (e instanceof UpstreamError) {
      console.error(e)
      return fail(502, 'upstream_error', 'external route or bus API failed')
    }
    console.error(e)
    return fail(500, 'internal_error', 'recommendation failed')
  }
})
