type Coord = { lat: number; lng: number }

function getPosition(options: PositionOptions): Promise<Coord> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('unsupported'))
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }), reject, options)
  })
}

/**
 * 브라우저 위치. 권한이 없거나 실패하면 reject.
 * GPS가 없는 PC(Windows 위치 서비스 = Wi-Fi 기반)는 고정밀 요청이 시간 초과되기 쉬워, 거부가 아니면 저정밀로 한 번 더 묻는다
 */
export async function currentPosition(): Promise<Coord> {
  try {
    return await getPosition({ enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 })
  } catch (e) {
    if ((e as GeolocationPositionError).code === 1) throw e
    return getPosition({ enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 })
  }
}

/** 실패 이유별 안내. 1=권한 거부, 2=기기가 위치를 못 구함, 3=시간 초과 */
export function locationErrorText(e: unknown): string {
  switch ((e as GeolocationPositionError | undefined)?.code) {
    case 1:
      // Windows에서 브라우저 자체의 위치 접근이 꺼져 있어도 사이트 권한 거부(1)로 온다
      return '위치 접근이 막혀 있어요. 사이트 권한(주소창 자물쇠)과 Windows 설정 > 개인 정보 및 보안 > 위치의 "데스크톱 앱이 위치에 액세스하도록 허용"을 모두 확인해 주세요.'
    case 2:
      return '기기에서 위치를 구하지 못했어요. Windows 설정 > 개인 정보 및 보안 > 위치에서 위치 서비스가 켜져 있는지 확인해 주세요.'
    case 3:
      return '위치를 찾는 데 시간이 너무 오래 걸려요. 잠시 후 다시 시도해 주세요.'
    default:
      return '이 브라우저에서는 위치를 쓸 수 없어요.'
  }
}
