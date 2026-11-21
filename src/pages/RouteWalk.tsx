import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { BackHeader } from '../components/BackHeader'
import { KakaoMap } from '../components/KakaoMap'
import { RouteTabs } from '../components/RouteTabs'
import { formatClock, formatDistance, formatDuration } from '../lib/format'
import { formatPace, pickDefaultPace } from '../lib/pace'
import { readRoute } from '../lib/routeParams'
import { CROSSWALK_MEAN_SEC, lateBySec, requiredPaceForTarget, runEtaSec, todayAt } from '../lib/runEta'
import { RecommendError } from '../recommend/api'
import { logTargetTime, requestWalk, type WalkResult } from '../recommend/walkApi'
import { usePaceData } from '../pace/usePaceData'
import auth from '../styles/Auth.module.css'
import styles from '../styles/Transit.module.css'

type Outcome = { key: string; result?: WalkResult; code?: string }

const ERROR_TEXT: Record<string, string> = {
  no_walk_route: '걸어서 갈 수 있는 경로가 없어요. 너무 먼 거리일 수 있어요.',
  upstream_error: '경로 정보를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.',
  rate_limited: '요청이 너무 많아요. 1분쯤 뒤에 다시 시도해 주세요.',
}

export function RouteWalk({ tab }: { tab: 'walk' | 'run' }) {
  const [params] = useSearchParams()
  const route = readRoute(params)
  const { status, user, error: authError } = useAuth()
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [retry, setRetry] = useState(0)
  const wk = route?.wk

  useEffect(() => {
    if (!route || status !== 'ready') return
    let active = true
    const key = `${route.wk}:${retry}`
    requestWalk({ clientRequestId: route.wk, origin: route.origin, dest: route.dest })
      .then((result) => active && setOutcome({ key, result }))
      .catch((e) => active && setOutcome({ key, code: e instanceof RecommendError ? e.code : 'unknown' }))
    return () => {
      active = false
    }
    // route는 주소에서 매번 새로 만들어지므로 요청 키만 의존성으로 쓴다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wk, status, retry])

  if (!route) {
    return (
      <div className={auth.page}>
        <BackHeader />
        <main className={auth.main}>
          <h1 className={auth.title}>길찾기 정보가 없어요</h1>
          <Link to="/">처음 화면에서 다시 검색하기</Link>
        </main>
      </div>
    )
  }

  const current = outcome?.key === `${route.wk}:${retry}` ? outcome : null
  const result = current?.result

  return (
    <div className={`${auth.page} ${styles.withMap}`}>
      <BackHeader />
      <main className={auth.main}>
        <h1 className={styles.routeTitle}>
          {route.origin.name} → {route.dest.name}
        </h1>
        <RouteTabs current={tab} query={params.toString()} />

        {status === 'error' && (
          <p role="alert" className={styles.alert}>
            {authError ?? '연결하지 못했어요.'}{' '}
            <button type="button" className={styles.linkButton} onClick={() => window.location.reload()}>
              다시 시도
            </button>
          </p>
        )}

        {!current && status !== 'error' && (
          <div aria-busy="true" aria-label="경로 불러오는 중">
            <div className={`${auth.skeleton} ${auth.skeletonTall}`} />
          </div>
        )}

        {current?.code && (
          <section className={auth.card} aria-labelledby="walk-error">
            <h2 id="walk-error" className={auth.cardTitle}>
              경로를 찾지 못했어요
            </h2>
            <p className={auth.cardText}>{ERROR_TEXT[current.code] ?? '문제가 생겼어요. 잠시 후 다시 시도해 주세요.'}</p>
            {current.code !== 'no_walk_route' && (
              <button type="button" className={auth.secondary} onClick={() => setRetry((n) => n + 1)}>
                다시 시도
              </button>
            )}
          </section>
        )}

        {result && (
          <>
            <div className={styles.mapBleed}>
              <KakaoMap
                label={`${route.origin.name}에서 ${route.dest.name}까지 ${formatDistance(result.distanceM)} 경로`}
                markers={[
                  { lat: route.origin.lat, lng: route.origin.lng, title: route.origin.name },
                  { lat: route.dest.lat, lng: route.dest.lng, title: route.dest.name },
                ]}
                lines={[{ points: result.path, color: '#1d4ed8' }]}
                height={240}
              />
            </div>
            {tab === 'walk' ? <WalkSummary result={result} /> : <RunSummary result={result} userId={user?.id ?? null} route={route} />}
          </>
        )}
      </main>
    </div>
  )
}

function WalkSummary({ result }: { result: WalkResult }) {
  // 도착 예상은 화면을 연 시각 기준으로 한 번만 계산한다
  const [openedAt] = useState(() => Date.now())
  const arrival = new Date(openedAt + result.timeSec * 1000).toISOString()
  return (
    <section className={styles.summary} aria-labelledby="walk-title">
      <h2 id="walk-title" className={styles.baselineTitle}>
        도보 예상 시간
      </h2>
      <p className={styles.countdownValue}>{formatDuration(result.timeSec)}</p>
      <p className={styles.muted}>
        {formatDistance(result.distanceM)} · 도착 <time dateTime={arrival}>{formatClock(arrival)}</time> · 횡단보도 {result.crosswalkCount}개
      </p>
      <p className={styles.muted}>카카오 도보 경로 기준이에요. 뛰면 얼마나 줄어드는지는 러닝 탭에서 볼 수 있어요.</p>
    </section>
  )
}

interface RunProps {
  result: WalkResult
  userId: string | null
  route: NonNullable<ReturnType<typeof readRoute>>
}

function RunSummary({ result, userId, route }: RunProps) {
  const { state } = usePaceData(userId)
  const [mode, setMode] = useState<'normal' | 'sprint'>('normal')

  if (state.status !== 'ready') {
    return state.status === 'error' ? (
      <p className={styles.alert}>페이스를 불러오지 못했어요.</p>
    ) : (
      <div aria-busy="true" aria-label="페이스 불러오는 중">
        <div className={auth.skeleton} />
      </div>
    )
  }

  const { pace, defaults, gender, birthYear } = state.data
  const normal = pace?.normal_sec_per_km ?? pickDefaultPace(defaults, gender, birthYear)
  const sprint = pace?.sprint_sec_per_km ?? null
  const paceSec = mode === 'sprint' && sprint ? sprint : normal
  const eta = runEtaSec(result.distanceM, paceSec, result.crosswalkCount)
  const saved = result.timeSec - eta

  return (
    <>
      <section className={styles.summary} aria-labelledby="run-title">
        <h2 id="run-title" className={styles.baselineTitle}>
          러닝 예상 시간
        </h2>
        <p className={styles.countdownValue}>{formatDuration(eta)}</p>
        <p className={styles.muted}>
          {formatDistance(result.distanceM)} · {mode === 'sprint' ? '전력' : '평소'} {formatPace(paceSec)}/km
          {saved > 0 && ` · 도보 대비 −${Math.round(saved / 60)}분`}
          {!pace && ' (기본 페이스)'}
        </p>
        {result.crosswalkCount > 0 && (
          <p className={styles.muted}>
            횡단보도 {result.crosswalkCount}개 대기 포함 (±{result.crosswalkCount * Math.round(CROSSWALK_MEAN_SEC / 2)}초)
          </p>
        )}
        <fieldset className={styles.toggle}>
          <legend>페이스 모드</legend>
          <div className={styles.toggleRow}>
            <button type="button" className={styles.toggleButton} aria-pressed={mode === 'normal'} onClick={() => setMode('normal')}>
              평소 {formatPace(normal)}
            </button>
            <button type="button" className={styles.toggleButton} aria-pressed={mode === 'sprint'} disabled={!sprint} onClick={() => setMode('sprint')}>
              {sprint ? `전력 ${formatPace(sprint)}` : '전력 (미입력)'}
            </button>
          </div>
        </fieldset>
        {!sprint && (
          <p className={styles.muted}>
            {userId && pace ? <Link to="/pace">전력 페이스를 입력</Link> : '로그인하고 페이스를 입력'}하면 전력으로도 계산해요.
          </p>
        )}
      </section>
      <TargetTime result={result} normal={normal} sprint={sprint} route={route} />
    </>
  )
}

interface TargetProps {
  result: WalkResult
  normal: number
  sprint: number | null
  route: NonNullable<ReturnType<typeof readRoute>>
}

type TargetAnswer = { required: number | null; lateNormal: number; lateSprint: number | null }

/** 지금부터 30분 뒤 'HH:MM'. 빈 시각 칸은 폰에서 폭이 0처럼 보여서 기본값을 넣어 둔다 */
function inThirtyMinutes(): string {
  const d = new Date(Date.now() + 30 * 60_000)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function TargetTime({ result, normal, sprint, route }: TargetProps) {
  const [time, setTime] = useState(inThirtyMinutes)
  const [answer, setAnswer] = useState<TargetAnswer | null>(null)
  const [error, setError] = useState<string | null>(null)

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const now = new Date()
    const target = todayAt(time, now)
    if (target === null) return setError('도착하고 싶은 시각을 입력해 주세요.')
    if (target <= now.getTime()) return setError('이미 지난 시각이에요. 오늘 남은 시각으로 입력해 주세요.')
    setError(null)
    const { distanceM, crosswalkCount } = result
    setAnswer({
      required: requiredPaceForTarget(distanceM, crosswalkCount, target, now.getTime()),
      lateNormal: lateBySec(distanceM, normal, crosswalkCount, target, now.getTime()),
      lateSprint: sprint ? lateBySec(distanceM, sprint, crosswalkCount, target, now.getTime()) : null,
    })
    // 기능 사용 기록(KPI). 실패해도 계산 결과는 그대로 보여준다
    void logTargetTime({ origin: route.origin, dest: route.dest, targetArrivalAt: new Date(target).toISOString() }).catch(() => undefined)
  }

  const describe = (late: number, label: string) =>
    late > 0 ? `${label} ${Math.ceil(late / 60)}분 늦어요` : `${label} ${Math.floor(-late / 60)}분 일찍 도착해요`

  return (
    <form className={styles.baseline} onSubmit={onSubmit} aria-labelledby="target-title">
      <h2 id="target-title" className={styles.baselineTitle}>
        목표 시간 역계산
      </h2>
      <div className={styles.inputs}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>도착하고 싶은 시각</span>
          <input className={styles.input} type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
        </label>
        <button type="submit" className={styles.targetButton}>
          계산
        </button>
      </div>
      {error && (
        <p role="alert" className={styles.errorText}>
          {error}
        </p>
      )}
      {answer && (
        <div role="status">
          <p className={styles.big}>{answer.required ? `필요 페이스 ${formatPace(answer.required)}/km` : '시간이 너무 부족해요'}</p>
          <p className={styles.muted}>
            {describe(answer.lateNormal, '평소 페이스면')}
            {answer.lateSprint !== null && ` · ${describe(answer.lateSprint, '전력이면')}`}
          </p>
        </div>
      )}
    </form>
  )
}
