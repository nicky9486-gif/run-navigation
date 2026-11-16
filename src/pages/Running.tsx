import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { formatCountdown, formatDistance } from '../lib/format'
import { formatPace } from '../lib/pace'
import { markArrived } from '../recommend/api'
import { useCountdown } from '../recommend/useCountdown'
import { useRun } from '../recommend/useRun'
import auth from '../styles/Auth.module.css'
import styles from '../styles/Transit.module.css'

export function Running() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { state, reload } = useRun(id)
  const left = useCountdown(state.status === 'ready' ? state.recommendation.bus_arrival_at : null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (state.status === 'ready' && state.trip?.arrived_at) return <Navigate to={`/result/${id}`} replace />

  async function arrive() {
    if (pending || !id) return
    setPending(true)
    setError(null)
    try {
      await markArrived(id)
      navigate(`/result/${id}`, { replace: true })
    } catch {
      setError('도착을 기록하지 못했어요. 다시 눌러 주세요.')
      setPending(false)
    }
  }

  return (
    <div className={auth.page}>
      <main className={auth.main}>
        {state.status === 'loading' && (
          <div aria-busy="true" aria-label="불러오는 중">
            <div className={`${auth.skeleton} ${auth.skeletonTall}`} />
          </div>
        )}

        {state.status === 'error' && (
          <section className={auth.card} aria-labelledby="run-error">
            <h2 id="run-error" className={auth.cardTitle}>
              기록을 불러오지 못했어요
            </h2>
            <button type="button" className={auth.secondary} onClick={reload}>
              다시 시도
            </button>
          </section>
        )}

        {state.status === 'ready' && !state.trip && (
          <section className={auth.card} aria-labelledby="no-trip">
            <h2 id="no-trip" className={auth.cardTitle}>
              뛰기 시작 기록이 없어요
            </h2>
            <Link to="/">처음 화면으로</Link>
          </section>
        )}

        {state.status === 'ready' && state.trip && (
          <>
            <div className={styles.quitBar}>
              <Link to="/" className={styles.quit}>
                그만두기
              </Link>
            </div>
            <h1 className={`${auth.title} ${styles.center} ${styles.bigTitle}`}>{state.recommendation.bus_stops?.name ?? ''} 정류장으로 뛰는 중</h1>
            <section className={styles.countdown} aria-labelledby="bus-left">
              <h2 id="bus-left" className={styles.baselineTitle}>
                {state.recommendation.route_name}번 도착까지
              </h2>
              <p className={styles.countdownValue}>
                <time dateTime={state.recommendation.bus_arrival_at}>{formatCountdown(left ?? 0)}</time>
              </p>
              <p className={styles.muted}>
                목표 페이스 {formatPace(state.recommendation.judge_pace_sec)}/km · {formatDistance(state.recommendation.run_distance_m)} · 횡단보도 {state.recommendation.crosswalk_count}개
              </p>
            </section>
            {error && (
              <p role="alert" className={styles.alert}>
                {error}
              </p>
            )}
            <button type="button" className={styles.arrive} disabled={pending} onClick={arrive}>
              <span className={styles.arriveLabel}>{pending ? '기록 중…' : '도착!'}</span>
              <span>정류장에 도착하면 눌러 주세요</span>
            </button>
            <p className={auth.note}>누른 시각으로 예상 시간과 실제 시간을 비교해요</p>
          </>
        )}
      </main>
    </div>
  )
}
