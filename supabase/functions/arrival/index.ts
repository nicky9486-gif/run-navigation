// 경로 목록에서 고른 경로의 첫 버스 실시간 도착 (지도 앱의 "N분 후 도착"). 검색 기록은 남기지 않는다.
// POST { stop: { name, lat, lng }, routeNames: string[] }
import { ggArrivals, ggStationsAround, UpstreamError } from '../_shared/clients.ts'
import { listFrom, matchStation, parseArrivals, parseStations } from '../_shared/gyeonggi.ts'
import { authenticate, CORS, fail, json, readCoord, serve } from '../_shared/http.ts'
import { ARRIVAL_LIMITS, memoryLimiter } from '../_shared/rateLimit.ts'

const MAX_ROUTE_NAMES = 12
const limited = memoryLimiter(ARRIVAL_LIMITS)

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'POST only')
  const auth = await authenticate(req)
  if (!auth) return fail(401, 'unauthorized', 'sign in (anonymous is fine) first')
  if (limited(auth.userId)) return fail(429, 'rate_limited', 'too many requests, try again in a minute')

  const raw = (await req.json().catch(() => null)) as { stop?: { name?: unknown }; routeNames?: unknown } | null
  const point = readCoord(raw?.stop)
  const name = typeof raw?.stop?.name === 'string' ? raw.stop.name.trim().slice(0, 80) : ''
  const routeNames = Array.isArray(raw?.routeNames)
    ? raw.routeNames.filter((n): n is string => typeof n === 'string' && n.length <= 20).slice(0, MAX_ROUTE_NAMES)
    : []
  if (!point || !name || routeNames.length === 0) return fail(400, 'invalid_request', 'stop {name, lat, lng} and routeNames are required')

  try {
    const station = matchStation(name, point, parseStations(listFrom(await ggStationsAround(point))))
    // 경기도 밖(서울 등) 정류장은 경기도 API에 없다
    if (!station) return json(200, { stationId: null, arrivals: [] })
    const arrivals = parseArrivals(listFrom(await ggArrivals(station.stationId)))
      .filter((a) => routeNames.includes(a.routeName))
      .map((a) => ({ routeName: a.routeName, predictSec: a.predictSec }))
      .sort((a, b) => (a.predictSec ?? Infinity) - (b.predictSec ?? Infinity))
    return json(200, { stationId: station.stationId, arrivals })
  } catch (e) {
    // 어느 외부 API가 어떻게 실패했는지는 서버 로그에만 남기고 사용자에게는 일반 문구만
    if (e instanceof UpstreamError) {
      console.error(e)
      return fail(502, 'upstream_error', 'external route or bus API failed')
    }
    console.error(e)
    return fail(500, 'internal_error', 'arrival lookup failed')
  }
})
