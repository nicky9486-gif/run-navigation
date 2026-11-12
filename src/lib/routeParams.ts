// 결과 화면 주소의 출발·도착과 요청 키. k = 대중교통 추천, wk = 도보·러닝 (탭끼리 같은 주소를 쓴다)
export interface RouteParams {
  k: string
  wk: string
  origin: { lat: number; lng: number; name: string }
  dest: { lat: number; lng: number; name: string; placeId?: string }
}

export function readRoute(p: URLSearchParams): RouteParams | null {
  const num = (key: string) => Number(p.get(key))
  const k = p.get('k')
  const wk = p.get('wk')
  const origin = { lat: num('olat'), lng: num('olng'), name: p.get('oname') ?? '출발지' }
  const dest = { lat: num('dlat'), lng: num('dlng'), name: p.get('dname') ?? '', placeId: p.get('dpid') ?? undefined }
  if (!k || !wk || !origin.lat || !origin.lng || !dest.lat || !dest.lng || !dest.name) return null
  return { k, wk, origin, dest }
}

export function newRouteQuery(origin: RouteParams['origin'], dest: RouteParams['dest']): string {
  const q = new URLSearchParams({
    k: crypto.randomUUID(),
    wk: crypto.randomUUID(),
    olat: String(origin.lat),
    olng: String(origin.lng),
    oname: origin.name,
    dlat: String(dest.lat),
    dlng: String(dest.lng),
    dname: dest.name,
  })
  if (dest.placeId) q.set('dpid', dest.placeId)
  return q.toString()
}
