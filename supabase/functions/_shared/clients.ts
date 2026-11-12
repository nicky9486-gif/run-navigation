// 외부 API 호출 (Deno 전용). 키는 Supabase 비밀값에서만 읽는다.
type Point = [number, number]

export class UpstreamError extends Error {
  constructor(public source: string, public status: number) {
    super(`${source} responded ${status}`)
  }
}

function env(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`missing secret ${name}`)
  return value
}

async function getJson(source: string, url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new UpstreamError(source, res.status)
  return res.json()
}

const kakaoHeaders = () => ({ Authorization: `KakaoAK ${env('KAKAO_REST_API_KEY')}` })
const xy = (prefix: string, [x, y]: Point) => ({ [`${prefix}_x`]: String(x), [`${prefix}_y`]: String(y) })

export const kakaoTransit = (origin: Point, dest: Point) =>
  getJson('kakao_transit', `https://dapi.kakao.com/v2/routing/publictraffic?${new URLSearchParams({ ...xy('start', origin), ...xy('end', dest) })}`, kakaoHeaders())

export const kakaoWalk = (origin: Point, dest: Point) =>
  getJson('kakao_walk', `https://dapi.kakao.com/v2/routing/walk?${new URLSearchParams({ ...xy('start', origin), ...xy('end', dest) })}`, kakaoHeaders())

const gg = (service: string, op: string, params: Record<string, string>) =>
  getJson(
    `gg_${op}`,
    `https://apis.data.go.kr/6410000/${service}/v2/${op}?${new URLSearchParams({ serviceKey: env('DATA_GO_KR_SERVICE_KEY'), format: 'json', ...params })}`,
  )

export const ggStationsAround = ([x, y]: Point) => gg('busstationservice', 'getBusStationAroundListv2', { x: String(x), y: String(y) })
export const ggArrivals = (stationId: string) => gg('busarrivalservice', 'getBusArrivalListv2', { stationId })
export const ggArrivalItem = (stationId: string, routeId: string, staOrder: number) =>
  gg('busarrivalservice', 'getBusArrivalItemv2', { stationId, routeId, staOrder: String(staOrder) })
export const ggRouteStations = (routeId: string) => gg('busrouteservice', 'getBusRouteStationListv2', { routeId })
