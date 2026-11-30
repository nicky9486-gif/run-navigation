// 도보 경로 (러닝 탭·도보 탭·목표 시간 역계산). 카카오 도보 API는 REST 키가 필요해 서버에서 부른다.
// POST { clientRequestId, origin:{lat,lng}, dest:{lat,lng,name,placeId?}, mode?:'run_eta'|'target_time', targetArrivalAt? }
import { kakaoWalk, UpstreamError } from '../_shared/clients.ts'
import { authenticate, claimSearch, CORS, fail, json, parseRouteRequest, serve } from '../_shared/http.ts'
import { parseWalk } from '../_shared/kakao.ts'
import { searchLimitReached } from '../_shared/rateLimit.ts'

const DAY_MS = 24 * 60 * 60 * 1000

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'POST only')

  const auth = await authenticate(req)
  if (!auth) return fail(401, 'unauthorized', 'sign in (anonymous is fine) first')
  const { userId, db } = auth

  const raw = await req.json().catch(() => null)
  const route = parseRouteRequest(raw)
  if (typeof route === 'string') return fail(400, 'invalid_request', route)
  const mode = (raw as { mode?: unknown }).mode === 'target_time' ? 'target_time' : 'run_eta'

  let target: string | null = null
  if (mode === 'target_time') {
    const t = Date.parse(String((raw as { targetArrivalAt?: unknown }).targetArrivalAt ?? ''))
    // 지금부터 24시간 안의 도착 시각만 받는다
    if (!Number.isFinite(t) || t < Date.now() - 60_000 || t > Date.now() + DAY_MS) {
      return fail(400, 'invalid_request', 'targetArrivalAt must be an ISO time within the next 24 hours')
    }
    target = new Date(t).toISOString()
  }

  try {
    // 외부 API를 부르기 전에 사용자별 호출 제한부터 본다
    if (await searchLimitReached(db, userId)) return fail(429, 'rate_limited', 'too many requests, try again in a minute')
    // 같은 요청 키로 다시 오면 검색 행은 새로 만들지 않는다 (결정 15)
    const searchId = await claimSearch(db, userId, route, mode, { target_arrival_at: target })
    const walk = parseWalk(await kakaoWalk(route.origin, route.dest))
    if (!walk) return fail(422, 'no_walk_route', 'no walking route (too far or unreachable)')
    await db.from('searches').update({ run_distance_m: Math.round(walk.distanceM) }).eq('id', searchId)
    return json(200, { searchId, ...walk })
  } catch (e) {
    // 어느 외부 API가 어떻게 실패했는지는 서버 로그에만 남기고 사용자에게는 일반 문구만
    if (e instanceof UpstreamError) {
      console.error(e)
      return fail(502, 'upstream_error', 'external route or bus API failed')
    }
    console.error(e)
    return fail(500, 'internal_error', 'walk route failed')
  }
})
