import { useEffect, useState } from 'react'
import { currentPosition, locationErrorText } from '../lib/location'
import { KakaoMap } from './KakaoMap'
import home from '../styles/Home.module.css'
import styles from '../styles/Transit.module.css'

// 위치를 모를 때 보여줄 곳: 수원시청 (MVP 지역)
const SUWON = { lat: 37.2636, lng: 127.0286 }

/**
 * 홈 지도. 위치 권한을 이미 허용한 사용자만 들어오자마자 내 위치를 보여준다.
 * 아직이면 수원 시내를 보여주고 [내 위치]를 누를 때 권한을 묻는다 (첫 화면에서 권한 창을 띄우지 않는다)
 */
export function HomeMap() {
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => {
        if (p.state === 'granted') return currentPosition().then((pos) => active && setMe(pos))
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  function locate() {
    setMessage('내 위치를 찾고 있어요…')
    currentPosition()
      .then((pos) => {
        setMe(pos)
        setMessage(null)
      })
      .catch((e) => setMessage(locationErrorText(e)))
  }

  const point = me ?? SUWON
  return (
    <section className={home.mapSection} aria-label="지도">
      <div className={styles.mapWrap}>
        <KakaoMap
          label={me ? '내 위치 주변 지도' : '수원 시내 지도'}
          markers={[{ ...point, title: me ? '내 위치' : '수원시청' }]}
          height="max(45vh, 300px)"
          className={home.mapSquare}
        />
        <button type="button" className={styles.mapButton} aria-label="내 위치로 이동" onClick={locate}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="7" />
            <circle cx="12" cy="12" r="2" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
        </button>
      </div>
      <p className={home.mapStatus} role="status">
        {message}
      </p>
    </section>
  )
}
