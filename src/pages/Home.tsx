import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { HomeMap } from '../components/HomeMap'
import { PlaceSearch } from '../components/PlaceSearch'
import { RecentSearches } from '../components/RecentSearches'
import type { Place } from '../lib/kakaoMaps'
import { FAQ } from '../lib/faq'
import { currentPosition, locationErrorText } from '../lib/location'
import { newRouteQuery } from '../lib/routeParams'
import styles from '../styles/Home.module.css'
import transit from '../styles/Transit.module.css'

export function Home() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [useCurrent, setUseCurrent] = useState(true)
  const [origin, setOrigin] = useState<Place | null>(null)
  const [dest, setDest] = useState<Place | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 위치를 못 얻어 출발지 검색으로 바꿨을 때만 그 입력칸으로 커서를 옮긴다
  const [focusOrigin, setFocusOrigin] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  /** 검색창이 화면 밖(최근 검색 아래)에 있어도 안내가 보이게 올린다 */
  function showForm(message: string) {
    setError(message)
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    formRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
  }

  /** 대중교통 결과로 이동. 요청 키는 주소에 담아 새로고침·재시도에도 같은 키를 쓴다 (결정 15) */
  async function go(to: Place) {
    if (pending) return
    setDest(to)
    if (!useCurrent && !origin) {
      setFocusOrigin(true)
      return showForm('출발지를 검색해서 골라 주세요.')
    }
    setPending(true)
    setError(null)
    try {
      const from = useCurrent ? { ...(await currentPosition()), name: '현재 위치' } : { lat: origin!.lat, lng: origin!.lng, name: origin!.name }
      navigate(`/transit?${newRouteQuery(from, { lat: to.lat, lng: to.lng, name: to.name, placeId: to.id })}`)
    } catch (e) {
      setUseCurrent(false)
      setFocusOrigin(true)
      setPending(false)
      showForm(`${locationErrorText(e)} 출발지를 검색해서 고르면 ${to.name}(으)로 바로 길찾기를 할 수 있어요.`)
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dest) return setError('도착지를 검색해서 골라 주세요.')
    void go(dest)
  }

  return (
    <div className={`${styles.page} ${transit.withMap}`}>
      <link rel="canonical" href="https://run-navigation.vercel.app/" />
      <header className={styles.header}>
        <h1 className={styles.brand}>
          {/* 이름이 바로 옆에 있어 아이콘은 장식(alt 비움) */}
          <img className={styles.brandIcon} src="/favicon.svg" alt="" width={36} height={36} />
          Run-Navigation
        </h1>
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
        <form ref={formRef} className={transit.searchForm} onSubmit={onSubmit} aria-labelledby="search-title">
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
            <PlaceSearch label="출발" value={origin} onChange={setOrigin} placeholder="출발지 검색" autoFocus={focusOrigin} />
          )}
          <PlaceSearch label="도착" value={dest} onChange={setDest} near={origin ?? undefined} placeholder="목적지 검색 (예: 수원역)" />
          <button type="submit" className={transit.primary} disabled={pending}>
            {pending ? '위치 확인 중…' : '길찾기'}
          </button>
        </form>
        <HomeMap />
        <RecentSearches disabled={pending} onPick={(place) => void go(place)} />
        <section className={styles.faq} aria-labelledby="faq-title">
          <h2 id="faq-title">자주 묻는 질문</h2>
          {FAQ.map(({ q, a }) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      </main>
      <footer className={styles.footer}>
        로그인 없이도 길찾기와 추천을 쓸 수 있어요 (기본 페이스 적용) · <Link to="/privacy">개인정보처리방침</Link>
      </footer>
    </div>
  )
}
