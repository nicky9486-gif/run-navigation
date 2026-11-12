import { useEffect, useRef, useState } from 'react'
import { loadKakaoMaps, type KakaoOverlay } from '../lib/kakaoMaps'
import styles from '../styles/Transit.module.css'

export interface MapMarker {
  lat: number
  lng: number
  title: string
}

interface Props {
  /** 지도 내용을 글로 설명 (스크린리더용) */
  label: string
  markers: MapMarker[]
  /** [경도, 위도] */
  path?: [number, number][]
  height?: number
}

/** 화면이 그려진 뒤에 SDK를 불러와 마커와 경로 선을 그린다. 내용이 바뀌면 다시 그린다 */
export function KakaoMap({ label, markers, path, height = 200 }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const signature = JSON.stringify({ markers, path })

  useEffect(() => {
    let cancelled = false
    const overlays: KakaoOverlay[] = []
    let resize: ResizeObserver | undefined
    const { markers: ms, path: ps } = JSON.parse(signature) as { markers: MapMarker[]; path?: [number, number][] }
    loadKakaoMaps()
      .then(({ maps }) => {
        if (cancelled || !ref.current || ms.length === 0) return
        // 마커가 바뀌어 다시 그릴 때 이전 지도가 겹쳐 남지 않게 비운다
        ref.current.replaceChildren()
        const map = new maps.Map(ref.current, { center: new maps.LatLng(ms[0].lat, ms[0].lng), level: 4 })
        const bounds = new maps.LatLngBounds()
        for (const m of ms) {
          const position = new maps.LatLng(m.lat, m.lng)
          overlays.push(new maps.Marker({ map, position, title: m.title }))
          bounds.extend(position)
        }
        if (ps?.length) {
          const linePath = ps.map(([x, y]) => new maps.LatLng(y, x))
          linePath.forEach((p) => bounds.extend(p))
          overlays.push(new maps.Polyline({ map, path: linePath, strokeWeight: 5, strokeColor: '#1D4ED8', strokeOpacity: 0.9 }))
        }
        const fit = () => (ms.length + (ps?.length ?? 0) > 1 ? map.setBounds(bounds) : map.setCenter(new maps.LatLng(ms[0].lat, ms[0].lng)))
        fit()
        // 컴퓨터 화면 전환·창 크기 변경 때 지도가 처음 크기에 묶이지 않게 한다
        resize = new ResizeObserver(() => {
          map.relayout()
          fit()
        })
        resize.observe(ref.current)
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
      resize?.disconnect()
      overlays.forEach((o) => o.setMap(null))
    }
  }, [signature])

  return (
    <div className={styles.map} style={{ height }} role="img" aria-label={label}>
      {failed ? <p className={styles.mapFallback}>지도를 불러오지 못했어요</p> : <div ref={ref} className={styles.mapCanvas} />}
    </div>
  )
}
