import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { PlaceSearch } from '../components/PlaceSearch'
import type { Place } from '../lib/kakaoMaps'
import styles from '../styles/Home.module.css'
import transit from '../styles/Transit.module.css'

function currentPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('unsupported'))
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      reject,
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    )
  })
}

export function Home() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [useCurrent, setUseCurrent] = useState(true)
  const [origin, setOrigin] = useState<Place | null>(null)
  const [dest, setDest] = useState<Place | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (!dest) return setError('도착지를 검색해서 골라 주세요.')
    if (!useCurrent && !origin) return setError('출발지를 검색해서 골라 주세요.')
    setPending(true)
    setError(null)
    try {
      const from = useCurrent ? { ...(await currentPosition()), name: '현재 위치' } : { lat: origin!.lat, lng: origin!.lng, name: origin!.name }
      // 요청 키를 주소에 담아 새로고침·재시도에도 같은 키를 쓴다 (중복 요청 방지, 결정 15)
      const params = new URLSearchParams({
        k: crypto.randomUUID(),
        olat: String(from.lat),
        olng: String(from.lng),
        oname: from.name,
        dlat: String(dest.lat),
        dlng: String(dest.lng),
        dname: dest.name,
        dpid: dest.id,
      })
      navigate(`/transit?${params}`)
    } catch {
      setUseCurrent(false)
      setError('현재 위치를 알 수 없어요. 위치 권한을 확인하거나 출발지를 검색해 주세요.')
      setPending(false)
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.brand}>Run-Navigation</h1>
        {auth.status === 'loading' ? (
          <span className={styles.accountSkeleton} aria-hidden="true" />
        ) : auth.isAnonymous ? (
          <Link to="/login" className={styles.account}>
            로그인
          </Link>
        ) : (
          <Link to="/me" className={styles.account}>
            {auth.nickname ? `${auth.nickname} 님` : '내 정보'}
          </Link>
        )}
      </header>
      <main className={styles.main}>
        <form className={transit.searchForm} onSubmit={onSubmit} aria-labelledby="search-title">
          <h2 id="search-title" className="visually-hidden">
            길찾기
          </h2>
          {error && (
            <p role="alert" className={transit.alert}>
              {error}
            </p>
          )}
          {useCurrent ? (
            <div className={transit.field}>
              <span className={transit.fieldLabel}>출발</span>
              <div className={transit.chosen}>
                <strong>현재 위치</strong>
                <button type="button" className={transit.linkButton} onClick={() => setUseCurrent(false)}>
                  출발지 검색
                </button>
              </div>
            </div>
          ) : (
            <PlaceSearch label="출발" value={origin} onChange={setOrigin} placeholder="출발지 검색" />
          )}
          <PlaceSearch label="도착" value={dest} onChange={setDest} near={origin ?? undefined} placeholder="목적지 검색 (예: 수원역)" />
          <button type="submit" className={transit.primary} disabled={pending}>
            {pending ? '위치 확인 중…' : '길찾기'}
          </button>
        </form>
      </main>
      <footer className={styles.footer}>로그인 없이도 길찾기와 추천을 쓸 수 있어요 (기본 페이스 적용)</footer>
    </div>
  )
}
