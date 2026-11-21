import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { BackHeader } from '../components/BackHeader'
import { KakaoMap, type MapLine, type MapMarker } from '../components/KakaoMap'
import { RecommendationCard } from '../components/RecommendationCard'
import { RouteTabs } from '../components/RouteTabs'
import { TransitRoutes } from '../components/TransitRoutes'
import { boardingStops, routeLines } from '../lib/routeMap'
import { readRoute } from '../lib/routeParams'
import { RecommendError, requestRecommendation, startRun, type JudgeMode, type RecommendResult } from '../recommend/api'
import auth from '../styles/Auth.module.css'
import styles from '../styles/Transit.module.css'

type Outcome = { status: 'ready'; result: RecommendResult } | { status: 'error'; code: string }

const ERROR_TEXT: Record<string, string> = {
  unauthorized: '로그인 정보를 확인하지 못했어요. 새로고침해 주세요.',
  invalid_request: '출발·도착 정보가 올바르지 않아요. 처음부터 다시 검색해 주세요.',
  upstream_error: '버스·경로 정보를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.',
  rate_limited: '요청이 너무 많아요. 1분쯤 뒤에 다시 시도해 주세요.',
}
const REASON_TEXT = {
  no_bus_candidates: '이 경로에는 추천할 경기도 버스가 없어요. 지하철이나 서울 버스만 있는 경로일 수 있어요.',
  no_live_arrivals: '지금 운행 중인 버스 정보가 없어요. 운행이 끝난 시간일 수 있어요.',
}

export function Transit() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { status: authStatus, isAnonymous, error: authError } = useAuth()
  const route = readRoute(params)
  const input = route && { k: route.k, origin: route.origin, dest: route.dest, originName: route.origin.name }
  const [mode, setMode] = useState<JudgeMode>('normal')
  const [outcomes, setOutcomes] = useState<Partial<Record<JudgeMode, Outcome>>>({})
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [runError, setRunError] = useState<string | null>(null)
  // 목록에서 고른 대중교통 경로 (없으면 지도에 추천 정류장까지 뛰는 길을 그린다)
  const [picked, setPicked] = useState<number | null>(null)

  const key = input?.k
  useEffect(() => {
    if (!input || authStatus !== 'ready') return
    let active = true
    // 같은 요청 키로 보내므로 새로고침·재시도·이중 실행에도 서버는 한 번만 계산한다
    requestRecommendation({ clientRequestId: input.k, origin: input.origin, dest: input.dest, judgeMode: 'normal' })
      .then((result) => active && setOutcomes((prev) => ({ ...prev, normal: { status: 'ready', result } })))
      .catch((e) => active && setOutcomes((prev) => ({ ...prev, normal: { status: 'error', code: e instanceof RecommendError ? e.code : 'unknown' } })))
    return () => {
      active = false
    }
    // input은 주소에서 매번 새로 만들어지므로 요청 키만 의존성으로 쓴다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, authStatus, retry])

  if (!input) {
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

  const searchId = outcomes.normal?.status === 'ready' ? outcomes.normal.result.searchId : null
  const current = outcomes[mode]

  async function chooseMode(next: JudgeMode) {
    setMode(next)
    if (outcomes[next] || !searchId || !input) return
    setBusy(true)
    try {
      const result = await requestRecommendation({ clientRequestId: crypto.randomUUID(), origin: input.origin, dest: input.dest, judgeMode: next, searchId })
      setOutcomes((prev) => ({ ...prev, [next]: { status: 'ready', result } }))
    } catch (e) {
      setOutcomes((prev) => ({ ...prev, [next]: { status: 'error', code: e instanceof RecommendError ? e.code : 'unknown' } }))
    } finally {
      setBusy(false)
    }
  }

  async function run(id: string) {
    if (busy) return
    setBusy(true)
    setRunError(null)
    try {
      await startRun(id)
      navigate(`/run/${id}`)
    } catch {
      setRunError('뛰기를 시작하지 못했어요. 이미 이 검색에서 다른 정류장으로 뛰기를 시작했을 수 있어요.')
      setBusy(false)
    }
  }

  function refresh() {
    const next = new URLSearchParams(params)
    next.set('k', crypto.randomUUID())
    setOutcomes({})
    setMode('normal')
    setPicked(null)
    navigate(`/transit?${next}`, { replace: true })
  }

  const withRoutes = Object.values(outcomes).find((o) => o?.status === 'ready' && o.result.routes?.length)
  const routes = withRoutes?.status === 'ready' ? (withRoutes.result.routes ?? []) : []
  const rec = current?.status === 'ready' ? current.result.recommendation : null
  const stop = rec?.bus_stops
  const runPath = current?.status === 'ready' ? (current.result.runPath ?? []) : []
  const pickedRoute = picked === null ? null : routes[picked]
  const ends: MapMarker[] = [
    { lat: input.origin.lat, lng: input.origin.lng, title: input.originName },
    { lat: input.dest.lat, lng: input.dest.lng, title: input.dest.name },
  ]
  let markers: MapMarker[]
  let lines: MapLine[]
  let mapLabel: string
  if (pickedRoute) {
    markers = [...ends, ...boardingStops(pickedRoute)]
    lines = routeLines(pickedRoute, [input.origin.lng, input.origin.lat], [input.dest.lng, input.dest.lat])
    mapLabel = `고른 대중교통 경로: ${pickedRoute.legs
      .filter((l) => l.type !== 'WALK')
      .map((l) => `${l.from}에서 ${l.names.join(', ')}`)
      .join(', ')}`
  } else {
    // 더 빠른 버스가 있으면 그 정류장을 빨간 큰 핀으로, 뛰는 길은 주황 선으로
    markers = [...ends, ...(rec && stop?.lat && stop.lng ? [{ lat: stop.lat, lng: stop.lng, title: `${stop.name} (${rec.route_name}번)`, highlight: rec.is_recommended }] : [])]
    lines = runPath.length > 1 ? [{ points: runPath, color: '#f97316' }] : []
    mapLabel = `출발지와 도착지${rec && stop ? `, ${rec.is_recommended ? '뛰어서 탈 추천 정류장' : '가장 가까웠던 후보 정류장'}(${stop.name})까지 뛰는 길` : ''}`
  }

  function pick(index: number | null) {
    setPicked(index)
    // 휴대폰에서는 지도가 위에 있어 경로를 고르면 지도로 올려 보여준다 (컴퓨터는 지도가 옆에 고정)
    if (index !== null && window.matchMedia('(max-width: 1023px)').matches) {
      document.getElementById('route-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <div className={`${auth.page} ${styles.withMap}`}>
      <BackHeader />
      <main className={auth.main}>
        <h1 className={styles.routeTitle}>
          {input.originName} → {input.dest.name}
        </h1>
        <RouteTabs current="transit" query={params.toString()} />
        <div id="route-map" className={styles.mapBleed}>
          <KakaoMap label={mapLabel} markers={markers} lines={lines} height={240} />
          {pickedRoute && (
            <button type="button" className={styles.linkButton} onClick={() => setPicked(null)}>
              {rec ? '추천 정류장 다시 보기' : '경로 선택 해제'}
            </button>
          )}
        </div>

        {runError && (
          <p role="alert" className={styles.alert}>
            {runError}
          </p>
        )}

        {authStatus === 'error' && (
          <p role="alert" className={styles.alert}>
            {authError ?? '연결하지 못했어요.'}{' '}
            <button type="button" className={styles.linkButton} onClick={() => window.location.reload()}>
              다시 시도
            </button>
          </p>
        )}

        {!current && authStatus !== 'error' && (
          <div aria-busy="true" aria-label="추천 계산 중">
            <div className={`${auth.skeleton} ${auth.skeletonTall}`} />
            <p className={styles.muted}>주변 정류장의 실시간 버스 도착 정보를 확인하고 있어요…</p>
          </div>
        )}

        {current?.status === 'error' && current.code === 'sprint_pace_missing' && (
          <section className={auth.card} aria-labelledby="sprint-missing">
            <h2 id="sprint-missing" className={auth.cardTitle}>
              전력 페이스가 아직 없어요
            </h2>
            <p className={auth.cardText}>전력 페이스를 저장하면 전력 기준으로도 판단해 드려요.</p>
            <div className={auth.links}>
              {isAnonymous ? <Link to="/login">로그인하고 입력하기</Link> : <Link to="/pace">전력 페이스 입력하기</Link>}
              <button type="button" className={styles.linkButton} onClick={() => setMode('normal')}>
                평소 페이스로 보기
              </button>
            </div>
          </section>
        )}

        {current?.status === 'error' && current.code !== 'sprint_pace_missing' && (
          <section className={auth.card} aria-labelledby="rec-error">
            <h2 id="rec-error" className={auth.cardTitle}>
              추천을 계산하지 못했어요
            </h2>
            <p className={auth.cardText}>{ERROR_TEXT[current.code] ?? '문제가 생겼어요. 잠시 후 다시 시도해 주세요.'}</p>
            <button
              type="button"
              className={auth.secondary}
              onClick={() => {
                setOutcomes((prev) => ({ ...prev, [mode]: undefined }))
                if (mode === 'normal') setRetry((n) => n + 1)
                else void chooseMode(mode)
              }}
            >
              다시 시도
            </button>
          </section>
        )}

        {current?.status === 'ready' && !current.result.recommendation && (
          <section className={auth.card} aria-labelledby="no-candidate">
            <h2 id="no-candidate" className={auth.cardTitle}>
              추천할 버스가 없어요
            </h2>
            <p className={auth.cardText}>{REASON_TEXT[current.result.reason ?? 'no_bus_candidates']}</p>
          </section>
        )}

        {current?.status === 'ready' && current.result.recommendation && (
          <RecommendationCard
            rec={current.result.recommendation}
            mode={mode}
            busy={busy}
            onMode={(m) => void chooseMode(m)}
            onRun={() => void run(current.result.recommendation!.id)}
            onRefresh={refresh}
          />
        )}

        <TransitRoutes routes={routes} selected={picked} onSelect={pick} />
      </main>
    </div>
  )
}
