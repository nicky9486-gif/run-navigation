// 러닝 환승 추천 (docs/erd.md 시나리오 1·4·6, docs/spike.md S2~S6)
// POST { clientRequestId, origin:{lat,lng}, dest:{lat,lng,name,placeId?}, judgeMode?:'normal'|'sprint', searchId? }
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.115.0'
import { chooseBest, pickCandidates, rideFraction } from '../_shared/candidates.ts'
import { ggArrivalItem, ggArrivals, ggRouteStations, ggStationsAround, kakaoTransit, kakaoWalk, UpstreamError } from '../_shared/clients.ts'
import { ALGO_VERSION, MAX_CANDIDATES, SAFETY_BUFFER_SEC } from '../_shared/config.ts'
import { listFrom, matchStation, parseArrivals, parseRouteStations, parseStations, type RouteStation } from '../_shared/gyeonggi.ts'
import { judge, type Judgement } from '../_shared/judge.ts'
import { parseTransit, parseWalk, type BusLeg } from '../_shared/kakao.ts'
import { pickDefaultPace, type DefaultPaceRow, type Gender } from '../_shared/pace.ts'

type Point = [number, number]
type JudgeMode = 'normal' | 'sprint'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// 출발지에서 버스 노선을 최대 몇 개까지 따라가 볼지 (노선마다 경유정류소 API 1회)
const MAX_ROUTES = 2
// 카카오 경로의 탑승 정류장을 몇 곳까지 볼지 (정류장마다 주변정류소·도착정보 API 1회씩)
const MAX_BOARD_STATIONS = 3

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const fail = (status: number, error: string, message: string) => json(status, { error, message })

interface Body {
  clientRequestId: string
  origin: Point
  dest: Point
  destName: string
  destPlaceId: string | null
  judgeMode: JudgeMode
  searchId: string | null
}

function readCoord(v: unknown): Point | null {
  const c = v as { lat?: unknown; lng?: unknown } | null
  const lat = Number(c?.lat)
  const lng = Number(c?.lng)
  // 대한민국 범위 밖이면 거부
  if (!(lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132)) return null
  return [lng, lat]
}

function parseBody(raw: unknown): Body | string {
  const b = raw as Record<string, unknown> | null
  if (!b || typeof b !== 'object') return 'body must be JSON'
  if (typeof b.clientRequestId !== 'string' || !UUID.test(b.clientRequestId)) return 'clientRequestId must be a uuid'
  const origin = readCoord(b.origin)
  const dest = readCoord(b.dest)
  if (!origin || !dest) return 'origin and dest must be {lat,lng} inside Korea'
  const d = b.dest as Record<string, unknown>
  const destName = typeof d.name === 'string' ? d.name.trim().slice(0, 100) : ''
  if (!destName) return 'dest.name is required'
  const judgeMode = b.judgeMode === 'sprint' ? 'sprint' : 'normal'
  const searchId = typeof b.searchId === 'string' && UUID.test(b.searchId) ? b.searchId : null
  const destPlaceId = typeof d.placeId === 'string' ? d.placeId.slice(0, 40) : null
  return { clientRequestId: b.clientRequestId, origin, dest, destName, destPlaceId, judgeMode, searchId }
}

/** 요청 키로 검색 행을 먼저 만든다. 같은 키가 다시 오면 기존 행을 쓴다 (결정 15) */
async function claimSearch(db: SupabaseClient, userId: string, body: Body): Promise<string | null> {
  if (body.searchId) {
    const { data } = await db.from('searches').select('id').eq('id', body.searchId).eq('user_id', userId).maybeSingle()
    return data?.id ?? null
  }
  const row = {
    user_id: userId,
    client_request_id: body.clientRequestId,
    mode: 'transfer',
    dest_name: body.destName,
    dest_lat: body.dest[1],
    dest_lng: body.dest[0],
    dest_place_id: body.destPlaceId,
  }
  const inserted = await db.from('searches').insert(row).select('id').single()
  if (!inserted.error) return inserted.data.id
  if (inserted.error.code !== '23505') throw inserted.error
  const existing = await db.from('searches').select('id').eq('user_id', userId).eq('client_request_id', body.clientRequestId).single()
  if (existing.error) throw existing.error
  return existing.data.id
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

interface Candidate {
  station: RouteStation
  routeId: string
  routeName: string
  leg: BusLeg
  boardSeq: number
  alightSeq: number
  /** 탑승 정류장이면 이미 받은 도착 예측을 쓴다 */
  knownPredictSec: number | null | undefined
}

/** 카카오 경로의 탑승 정류장 → 같은 노선의 1.5km 안 정류장들 */
async function collectCandidates(origin: Point, legs: BusLeg[]): Promise<Candidate[]> {
  const routes: { leg: BusLeg; routeId: string; routeName: string; boardSeq: number; predictSec: number }[] = []
  const seenStations = new Set<string>()
  for (const leg of legs) {
    if (seenStations.size >= MAX_BOARD_STATIONS) break
    const board = matchStation(leg.boardName, leg.boardPoint, parseStations(listFrom(await ggStationsAround(leg.boardPoint))))
    if (!board || seenStations.has(board.stationId)) continue
    seenStations.add(board.stationId)
    for (const a of parseArrivals(listFrom(await ggArrivals(board.stationId)))) {
      // 운행 종료 등으로 예측값이 없으면 제외 (감사 2)
      if (a.predictSec !== null && leg.routeNames.includes(a.routeName)) {
        routes.push({ leg, routeId: a.routeId, routeName: a.routeName, boardSeq: a.staOrder, predictSec: a.predictSec })
      }
    }
  }
  // 탑승 정류장에 버스가 곧 오는 노선일수록 "걸어서는 놓치고 뛰면 잡는" 경우라 먼저 본다
  const chosen = routes.sort((a, b) => a.predictSec - b.predictSec).filter((r, i, all) => all.findIndex((x) => x.routeId === r.routeId) === i).slice(0, MAX_ROUTES)

  const candidates: Candidate[] = []
  for (const route of chosen) {
    const stations = parseRouteStations(listFrom(await ggRouteStations(route.routeId)))
    const alight = stations.find((s) => s.seq > route.boardSeq && matchStation(route.leg.alightName, s.point, [s]))
    if (!alight) continue
    for (const station of pickCandidates(stations, origin, route.boardSeq, alight.seq)) {
      if (candidates.some((c) => c.station.stationId === station.stationId && c.routeId === route.routeId)) continue
      candidates.push({
        station,
        routeId: route.routeId,
        routeName: route.routeName,
        leg: route.leg,
        boardSeq: route.boardSeq,
        alightSeq: alight.seq,
        knownPredictSec: station.seq === route.boardSeq ? route.predictSec : undefined,
      })
    }
  }
  return candidates.slice(0, MAX_CANDIDATES)
}

async function predictAt(c: Candidate): Promise<number | null> {
  if (c.knownPredictSec !== undefined) return c.knownPredictSec
  const [arrival] = parseArrivals(listFrom(await ggArrivalItem(c.station.stationId, c.routeId, c.station.seq)))
  return arrival?.predictSec ?? null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'POST only')

  const url = Deno.env.get('SUPABASE_URL')!
  const authHeader = req.headers.get('Authorization') ?? ''
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } })
  const { data: auth } = await userClient.auth.getUser()
  if (!auth.user) return fail(401, 'unauthorized', 'sign in (anonymous is fine) first')
  const userId = auth.user.id
  // 추천 행은 클라이언트가 못 만들게 되어 있어(RLS) 서버 권한으로 쓴다. user_id는 검증된 토큰에서만 가져온다
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const body = parseBody(await req.json().catch(() => null))
  if (typeof body === 'string') return fail(400, 'invalid_request', body)

  try {
    const searchId = await claimSearch(db, userId, body)
    if (!searchId) return fail(404, 'search_not_found', 'searchId does not belong to this user')

    const cached = await db.from('recommendations').select('*, bus_stops(name)').eq('search_id', searchId).eq('judge_mode', body.judgeMode).maybeSingle()
    if (cached.data) return json(200, { searchId, cached: true, recommendation: cached.data })

    const pace = await loadJudgePace(db, userId, body.judgeMode)
    if (!pace) return fail(409, 'sprint_pace_missing', 'save a sprint pace first')

    const startedMs = Date.now()
    const transit = parseTransit(await kakaoTransit(body.origin, body.dest))
    const baselineArrivalMs = transit.baselineSec === null ? null : startedMs + transit.baselineSec * 1000
    const candidates = await collectCandidates(body.origin, transit.busLegs)

    const evaluated: (Candidate & Judgement & { distanceM: number; busArrivalMs: number; recommendedArrivalMs: number; crosswalkCount: number })[] = []
    for (const c of candidates) {
      const predictSec = await predictAt(c)
      if (predictSec === null) continue
      const walk = parseWalk(await kakaoWalk(body.origin, c.station.point))
      if (!walk) continue
      const busArrivalMs = startedMs + predictSec * 1000
      const j = judge({ secondsUntilBus: predictSec, distanceM: walk.distanceM, judgePaceSec: pace.paceSec, crosswalkCount: walk.crosswalkCount })
      const recommendedArrivalMs = busArrivalMs + Math.round(c.leg.afterBoardingSec * rideFraction(c.boardSeq, c.station.seq, c.alightSeq)) * 1000
      evaluated.push({ ...c, ...j, distanceM: walk.distanceM, crosswalkCount: walk.crosswalkCount, busArrivalMs, recommendedArrivalMs })
    }

    const picked = chooseBest(evaluated, baselineArrivalMs)
    if (!picked) return json(200, { searchId, cached: false, recommendation: null, reason: candidates.length ? 'no_live_arrivals' : 'no_bus_candidates' })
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
    const saved = await db.from('recommendations').insert(row).select('*, bus_stops(name)').single()
    if (saved.error?.code === '23505') {
      // 같은 검색·같은 모드를 동시에 계산한 요청이 먼저 저장했다 → 그 결과를 쓴다
      const again = await db.from('recommendations').select('*, bus_stops(name)').eq('search_id', searchId).eq('judge_mode', body.judgeMode).single()
      return json(200, { searchId, cached: true, recommendation: again.data })
    }
    if (saved.error) throw saved.error
    return json(200, { searchId, cached: false, recommendation: saved.data, evaluatedCount: evaluated.length })
  } catch (e) {
    if (e instanceof UpstreamError) return fail(502, 'upstream_error', e.message)
    console.error(e)
    return fail(500, 'internal_error', 'recommendation failed')
  }
})
