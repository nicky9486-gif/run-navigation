// 카카오 지도 JS SDK를 공식 방식으로 불러온다. 내부 리소스 주소를 직접 쓰지 않는다 (daumcdn → kakaocdn 전환 안내 대응)
interface KakaoPlaceRaw {
  id: string
  place_name: string
  road_address_name: string
  address_name: string
  x: string
  y: string
}

interface KakaoServices {
  Places: new () => {
    keywordSearch: (
      query: string,
      callback: (data: KakaoPlaceRaw[], status: string) => void,
      options?: { location?: unknown; radius?: number; size?: number },
    ) => void
  }
  Status: { OK: string; ZERO_RESULT: string; ERROR: string }
}

export interface KakaoOverlay {
  setMap: (map: unknown | null) => void
}

export interface KakaoLatLngBounds {
  extend: (latlng: unknown) => void
}

export interface KakaoMapInstance {
  setBounds: (bounds: KakaoLatLngBounds) => void
  setCenter: (latlng: unknown) => void
  /** 컨테이너 크기가 바뀐 뒤 다시 맞춘다 */
  relayout: () => void
}

export interface KakaoNamespace {
  maps: {
    load: (callback: () => void) => void
    LatLng: new (lat: number, lng: number) => unknown
    LatLngBounds: new () => KakaoLatLngBounds
    Map: new (container: HTMLElement, options: { center: unknown; level: number }) => KakaoMapInstance
    Size: new (width: number, height: number) => unknown
    MarkerImage: new (src: string, size: unknown) => unknown
    Marker: new (options: { map: KakaoMapInstance; position: unknown; title?: string; image?: unknown; zIndex?: number }) => KakaoOverlay
    Polyline: new (options: {
      map: KakaoMapInstance
      path: unknown[]
      strokeWeight: number
      strokeColor: string
      strokeOpacity: number
      strokeStyle?: 'solid' | 'shortdash'
    }) => KakaoOverlay
    services: KakaoServices
  }
}

declare global {
  interface Window {
    kakao?: KakaoNamespace
  }
}

let loading: Promise<KakaoNamespace> | null = null

export function loadKakaoMaps(): Promise<KakaoNamespace> {
  if (window.kakao?.maps?.services) return Promise.resolve(window.kakao)
  loading ??= new Promise<KakaoNamespace>((resolve, reject) => {
    const key = import.meta.env.VITE_KAKAO_JS_KEY
    if (!key) {
      reject(new Error('.env.local 에 VITE_KAKAO_JS_KEY 가 필요합니다'))
      return
    }
    const script = document.createElement('script')
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&libraries=services&autoload=false`
    script.async = true
    script.onload = () => window.kakao!.maps.load(() => resolve(window.kakao!))
    script.onerror = () => {
      loading = null
      reject(new Error('카카오 지도 SDK를 불러오지 못했습니다'))
    }
    document.head.appendChild(script)
  })
  return loading
}

export interface Place {
  id: string
  name: string
  address: string
  lat: number
  lng: number
}

/** 키워드로 장소 검색. near가 있으면 그 주변 결과를 먼저 보여준다 */
export async function searchPlaces(query: string, near?: { lat: number; lng: number }): Promise<Place[]> {
  const kakao = await loadKakaoMaps()
  const { services } = kakao.maps
  return new Promise((resolve, reject) => {
    new services.Places().keywordSearch(
      query,
      (data, status) => {
        if (status === services.Status.ZERO_RESULT) return resolve([])
        if (status !== services.Status.OK) return reject(new Error('장소 검색에 실패했습니다'))
        resolve(
          data.map((d) => ({
            id: d.id,
            name: d.place_name,
            address: d.road_address_name || d.address_name,
            lat: Number(d.y),
            lng: Number(d.x),
          })),
        )
      },
      { size: 8, ...(near ? { location: new kakao.maps.LatLng(near.lat, near.lng) } : {}) },
    )
  })
}
