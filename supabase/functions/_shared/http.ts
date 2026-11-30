// Edge Function 공통: 응답 형식, 입력 검사, 사용자 확인, 요청 키로 검색 행 선점 (Deno 전용)
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.115.0'

type Point = [number, number]

// 우리 웹앱 주소에서 온 브라우저 요청만 응답을 읽을 수 있다 (예전엔 * 로 모든 사이트 허용)
export const ALLOWED_ORIGINS = ['https://run-navigation.vercel.app', 'http://localhost:5180', 'http://localhost:4180']

/** 요청 Origin이 허용 목록에 있으면 그대로, 아니면 운영 주소(브라우저가 응답을 막는다) */
export function allowOrigin(origin: string | null): string {
  return origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
}

/** Deno.serve 대신 쓴다. 모든 응답의 CORS 허용 주소를 요청 Origin 기준으로 바꾼다 */
export function serve(handler: (req: Request) => Response | Promise<Response>) {
  Deno.serve(async (req) => {
    const res = await handler(req)
    res.headers.set('Access-Control-Allow-Origin', allowOrigin(req.headers.get('Origin')))
    res.headers.set('Vary', 'Origin')
    return res
  })
}

export const CORS = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGINS[0],
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

export const fail = (status: number, error: string, message: string) => json(status, { error, message })

/** {lat,lng}를 [경도, 위도]로. 대한민국 범위 밖이면 null */
export function readCoord(v: unknown): Point | null {
  const c = v as { lat?: unknown; lng?: unknown } | null
  const lat = Number(c?.lat)
  const lng = Number(c?.lng)
  if (!(lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132)) return null
  return [lng, lat]
}

export interface RouteRequest {
  clientRequestId: string
  origin: Point
  dest: Point
  destName: string
  destPlaceId: string | null
}

export function parseRouteRequest(raw: unknown): RouteRequest | string {
  const b = raw as Record<string, unknown> | null
  if (!b || typeof b !== 'object') return 'body must be JSON'
  if (typeof b.clientRequestId !== 'string' || !UUID.test(b.clientRequestId)) return 'clientRequestId must be a uuid'
  const origin = readCoord(b.origin)
  const dest = readCoord(b.dest)
  if (!origin || !dest) return 'origin and dest must be {lat,lng} inside Korea'
  const d = b.dest as Record<string, unknown>
  const destName = typeof d.name === 'string' ? d.name.trim().slice(0, 100) : ''
  if (!destName) return 'dest.name is required'
  const destPlaceId = typeof d.placeId === 'string' ? d.placeId.slice(0, 40) : null
  return { clientRequestId: b.clientRequestId, origin, dest, destName, destPlaceId }
}

/** 요청의 토큰으로 사용자를 확인하고, 쓰기용 서버 권한 클라이언트를 만든다 */
export async function authenticate(req: Request): Promise<{ userId: string; db: SupabaseClient } | null> {
  const url = Deno.env.get('SUPABASE_URL')!
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data } = await userClient.auth.getUser()
  if (!data.user) return null
  // 추천·검색 행은 클라이언트가 못 만들게 되어 있어(RLS) 서버 권한으로 쓴다. user_id는 검증된 토큰에서만 가져온다
  return { userId: data.user.id, db: createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!) }
}

export type SearchMode = 'run_eta' | 'target_time' | 'transfer'

/** 요청 키로 검색 행을 먼저 만든다. 같은 키가 다시 오면 기존 행을 쓴다 (docs/erd.md 결정 15) */
export async function claimSearch(
  db: SupabaseClient,
  userId: string,
  r: RouteRequest,
  mode: SearchMode,
  extra: { target_arrival_at?: string | null } = {},
): Promise<string> {
  const row = {
    user_id: userId,
    client_request_id: r.clientRequestId,
    mode,
    dest_name: r.destName,
    dest_lat: r.dest[1],
    dest_lng: r.dest[0],
    dest_place_id: r.destPlaceId,
    ...extra,
  }
  const inserted = await db.from('searches').insert(row).select('id').single()
  if (!inserted.error) return inserted.data.id
  if (inserted.error.code !== '23505') throw inserted.error
  const existing = await db.from('searches').select('id').eq('user_id', userId).eq('client_request_id', r.clientRequestId).single()
  if (existing.error) throw existing.error
  return existing.data.id
}
