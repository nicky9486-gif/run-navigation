import { useEffect, useRef, useState } from 'react'
import { loadKakaoMaps, type KakaoOverlay } from '../lib/kakaoMaps'
import styles from '../styles/Transit.module.css'

export interface MapMarker {
  lat: number
  lng: number
  title: string
  /** 추천 정류장처럼 눈에 띄게 할 곳 (빨간 큰 핀) */
  highlight?: boolean
}

export interface MapLine {
  /** [경도, 위도] */
  points: [number, number][]
  color: string
  /** 도보 구간처럼 점선으로 */
  dashed?: boolean
}

interface Props {
  /** 지도 내용을 글로 설명 (스크린리더용) */
  label: string
  markers: MapMarker[]
  lines?: MapLine[]
  /** px 숫자 또는 CSS 값 (예: max(45vh, 300px)) */
  height?: number | string
  /** 화면마다 다른 모양(모서리 등)을 덧씌울 때 */
  className?: string
}

// 강조 핀: 기본 마커와 확실히 구분되게 빨간색·조금 더 크게
const HIGHLIGHT_PIN =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="48" viewBox="0 0 36 48"><path d="M18 0C8 0 0 8 0 18c0 13 18 30 18 30s18-17 18-30C36 8 28 0 18 0z" fill="#d7263d" stroke="#fff" stroke-width="2"/><circle cx="18" cy="18" r="7" fill="#fff"/></svg>',
  )

/** 화면이 그려진 뒤에 SDK를 불러와 마커와 경로 선을 그린다. 내용이 바뀌면 다시 그린다 */
export function KakaoMap({ label, markers, lines, height = 200, className }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const signature = JSON.stringify({ markers, lines })

  useEffect(() => {
    let cancelled = false
    const overlays: KakaoOverlay[] = []
    let resize: ResizeObserver | undefined
    const { markers: ms, lines: ls = [] } = JSON.parse(signature) as { markers: MapMarker[]; lines?: MapLine[] }
    loadKakaoMaps()
      .then(({ maps }) => {
        if (cancelled || !ref.current || ms.length === 0) return
        // 마커가 바뀌어 다시 그릴 때 이전 지도가 겹쳐 남지 않게 비운다
        ref.current.replaceChildren()
        const map = new maps.Map(ref.current, { center: new maps.LatLng(ms[0].lat, ms[0].lng), level: 4 })
        const bounds = new maps.LatLngBounds()
        let points = 0
        for (const line of ls) {
          const path = line.points.map(([x, y]) => new maps.LatLng(y, x))
          path.forEach((p) => bounds.extend(p))
          points += path.length
          overlays.push(
            new maps.Polyline({ map, path, strokeWeight: line.dashed ? 4 : 6, strokeColor: line.color, strokeOpacity: 0.9, strokeStyle: line.dashed ? 'shortdash' : 'solid' }),
          )
        }
        const pin = new maps.MarkerImage(HIGHLIGHT_PIN, new maps.Size(36, 48))
        for (const m of ms) {
          const position = new maps.LatLng(m.lat, m.lng)
          overlays.push(new maps.Marker({ map, position, title: m.title, ...(m.highlight ? { image: pin, zIndex: 10 } : {}) }))
          bounds.extend(position)
        }
        const fit = () => (ms.length + points > 1 ? map.setBounds(bounds) : map.setCenter(new maps.LatLng(ms[0].lat, ms[0].lng)))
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
    <div className={className ? `${styles.map} ${className}` : styles.map} style={{ height }} role="img" aria-label={label}>
      {failed ? <p className={styles.mapFallback}>지도를 불러오지 못했어요</p> : <div ref={ref} className={styles.mapCanvas} />}
    </div>
  )
}
