import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { etaErrorPercent, formatDuration } from '../lib/format'
import { reportResult } from '../recommend/api'
import { useRun } from '../recommend/useRun'
import auth from '../styles/Auth.module.css'
import styles from '../styles/Transit.module.css'

export function Result() {
  const { id } = useParams()
  const { isAnonymous } = useAuth()
  const { state, reload } = useRun(id)
  const [pending, setPending] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function answer(boarded: boolean) {
    if (pending !== null || !id) return
    setPending(boarded)
    setError(null)
    try {
      await reportResult(id, boarded)
      reload()
    } catch {
      setError('결과를 기록하지 못했어요. 다시 눌러 주세요.')
    } finally {
      setPending(null)
    }
  }

  if (state.status !== 'ready') {
    return (
      <div className={auth.page}>
        <main className={auth.main}>
          {state.status === 'loading' ? (
            <div aria-busy="true" aria-label="불러오는 중">
              <div className={`${auth.skeleton} ${auth.skeletonTall}`} />
            </div>
          ) : (
            <section className={auth.card} aria-labelledby="result-error">
              <h2 id="result-error" className={auth.cardTitle}>
                기록을 불러오지 못했어요
              </h2>
              <button type="button" className={auth.secondary} onClick={reload}>
                다시 시도
              </button>
            </section>
          )}
        </main>
      </div>
    )
  }

  const { recommendation: rec, trip } = state
  const predicted = rec.predicted_run_sec + rec.expected_wait_sec
  const actual = trip?.arrived_at ? (new Date(trip.arrived_at).getTime() - new Date(trip.run_started_at).getTime()) / 1000 : null
  const errorPct = actual !== null ? etaErrorPercent(actual, predicted) : null

  return (
    <div className={auth.page}>
      <main className={auth.main}>
        <h1 className={`${auth.title} ${styles.center} ${styles.bigTitle}`}>{rec.route_name}번 버스 탔나요?</h1>

        <section className={auth.card} aria-labelledby="this-run">
          <h2 id="this-run" className={auth.cardTitle}>
            이번 러닝
          </h2>
          <p className={auth.cardText}>
            예상 {formatDuration(predicted)}
            {actual !== null && (
              <>
                {' · 실제 '}
                <strong>{formatDuration(actual)}</strong>
              </>
            )}
          </p>
          {errorPct !== null && (
            <p className={styles.muted}>
              오차 {errorPct > 0 ? '+' : ''}
              {errorPct}%
            </p>
          )}
        </section>

        {error && (
          <p role="alert" className={styles.alert}>
            {error}
          </p>
        )}

        {trip?.reported_at ? (
          <>
            <p role="status" className={styles.done}>
              {trip.boarded ? '탔다고 기록했어요. 잘 뛰었어요!' : '놓쳤다고 기록했어요. 다음 추천에 반영할게요.'}
            </p>
            <Link to="/" className={styles.primary}>
              처음 화면으로
            </Link>
          </>
        ) : (
          <>
            <div className={styles.answerRow}>
              <button type="button" className={`${styles.answer} ${styles.yes}`} disabled={pending !== null} onClick={() => answer(true)}>
                {pending === true ? '기록 중…' : '탔어요'}
              </button>
              <button type="button" className={`${styles.answer} ${styles.no}`} disabled={pending !== null} onClick={() => answer(false)}>
                {pending === false ? '기록 중…' : '놓쳤어요'}
              </button>
            </div>
            <p className={auth.note}>한 번 누르면 바꿀 수 없어요. 추천 정확도를 높이는 데 쓰여요.</p>
          </>
        )}

        {isAnonymous && (
          <aside className={auth.card} aria-labelledby="login-hint">
            <h2 id="login-hint" className={auth.cardTitle}>
              내 페이스로 더 정확하게
            </h2>
            <p className={auth.cardText}>지금은 기본 페이스로 계산했어요. 로그인하고 페이스를 입력하면 추천이 정확해져요.</p>
            <Link to="/login">로그인하기</Link>
          </aside>
        )}
      </main>
    </div>
  )
}
