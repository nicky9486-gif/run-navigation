import { useEffect, useState } from 'react'
import type { LiveRouteOption, RouteOption } from '../../supabase/functions/_shared/kakao.ts'
import { formatClock } from '../lib/format'
import { legTone, type LegTone } from '../lib/routeMap'
import { requestArrivals, type LiveArrival } from '../recommend/api'
import styles from '../styles/Transit.module.css'

const CHIP: Record<LegTone, string> = {
  red: styles.chipRed,
  blue: styles.chipBlue,
  green: styles.chipGreen,
  subway: styles.chipSubway,
  walk: styles.chipSubway,
}

const minutes = (sec: number) => Math.max(1, Math.round(sec / 60))

interface Props {
  routes: LiveRouteOption[]
  selected: number | null
  onSelect: (index: number | null) => void
}

/** 카카오 대중교통 경로 목록 (지도 앱의 길찾기 결과처럼). 누르면 지도에 경로를 그리고 구간 안내·첫 버스 실시간 도착을 보여준다 */
export function TransitRoutes({ routes, selected, onSelect }: Props) {
  const [all, setAll] = useState(false)
  // 도착 예정은 목록을 처음 그린 시각 기준으로 한 번만 계산한다
  const [openedAt] = useState(() => Date.now())
  if (routes.length === 0) return null
  // 고른 경로가 접힌 쪽에 있으면 펼쳐서 보여준다
  const shown = all || (selected ?? 0) >= 5 ? routes : routes.slice(0, 5)

  return (
    <section aria-labelledby="routes-title">
      <h2 id="routes-title" className={styles.recentTitle}>
        대중교통 경로
      </h2>
      <p className={styles.muted}>지금 출발하면 도착하는 순서예요. 버스 기다리는 시간까지 더했어요. 누르면 지도에 표시해요.</p>
      <ol className={styles.routeList}>
        {shown.map((r, i) => {
          const rides = r.legs.filter((l) => l.type !== 'WALK')
          // 서버가 첫 버스 대기까지 더한 실제 도착(etaSec) 순으로 정렬해서 준다
          const arrival = new Date(openedAt + r.etaSec * 1000).toISOString()
          const open = selected === i
          return (
            <li key={i} className={styles.routeItem} data-selected={open || undefined}>
              <button type="button" className={styles.routePick} aria-expanded={open} onClick={() => onSelect(open ? null : i)}>
                <span className={styles.routeHead}>
                  <strong>{minutes(r.etaSec)}분</strong>
                  <span className={styles.muted}>
                    <time dateTime={arrival}>{formatClock(arrival)}</time> 도착 · 환승 {r.transfers}회 · 도보 {minutes(r.walkSec)}분
                    {r.fare ? ` · ${r.fare.toLocaleString('ko-KR')}원` : ''}
                  </span>
                </span>
                <span className={r.waitSec === null ? styles.muted : styles.waitLine}>
                  {r.waitSec === null ? `실시간 정보 없음 · 이동 ${minutes(r.totalSec)}분 (시간표 기준)` : `${r.liveBus}번 ${minutes(r.waitSec)}분 후 출발 · 이동 ${minutes(r.totalSec)}분`}
                </span>
                <span className={styles.chips} aria-label="타는 순서">
                  {rides.map((l, j) => (
                    <span key={j} className={`${styles.chip} ${CHIP[legTone(l)]}`}>
                      {l.type === 'SUBWAY' ? l.names[0] : l.names.join(' · ')}
                    </span>
                  ))}
                </span>
                {rides[0] && (
                  <span className={styles.muted}>
                    {rides[0].from} 승차 · {rides.at(-1)!.to} 하차
                  </span>
                )}
              </button>
              {open && <RouteDetail route={r} />}
            </li>
          )
        })}
      </ol>
      {routes.length > 5 && shown.length === 5 && (
        <button type="button" className={styles.linkButton} onClick={() => setAll(true)}>
          경로 {routes.length - 5}개 더 보기
        </button>
      )}
    </section>
  )
}

type Live = { status: 'loading' } | { status: 'ready'; arrivals: LiveArrival[] } | { status: 'error' }

/** 구간별 안내 + 첫 버스 실시간 도착 */
function RouteDetail({ route }: { route: RouteOption }) {
  const firstBus = route.legs.find((l) => l.type === 'BUS' && l.path.length)
  const [live, setLive] = useState<Live>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!firstBus) return
    let active = true
    const [lng, lat] = firstBus.path[0]
    requestArrivals({ name: firstBus.from, lat, lng }, firstBus.names)
      .then((arrivals) => active && setLive({ status: 'ready', arrivals }))
      .catch(() => active && setLive({ status: 'error' }))
    return () => {
      active = false
    }
  }, [firstBus, attempt])

  return (
    <div className={styles.routeDetail}>
      {firstBus && (
        <p className={styles.liveArrival} role="status">
          {live.status === 'loading' && `${firstBus.from} 버스 도착 정보를 확인하고 있어요…`}
          {live.status === 'error' && (
            <>
              실시간 도착 정보를 가져오지 못했어요.{' '}
              <button
                type="button"
                className={styles.linkButton}
                onClick={() => {
                  setLive({ status: 'loading' })
                  setAttempt((n) => n + 1)
                }}
              >
                다시 시도
              </button>
            </>
          )}
          {live.status === 'ready' &&
            (live.arrivals.some((a) => a.predictSec !== null)
              ? live.arrivals
                  .filter((a) => a.predictSec !== null)
                  .map((a) => `${a.routeName}번 ${minutes(a.predictSec!)}분 후`)
                  .join(' · ') + ` (${firstBus.from})`
              : `${firstBus.from}: 지금은 실시간 도착 정보가 없어요.`)}
        </p>
      )}
      <ol className={styles.steps}>
        {route.legs.map((l, i) => (
          <li key={i}>
            <span className={`${styles.stepDot} ${CHIP[legTone(l)]}`} aria-hidden="true" />
            {l.type === 'WALK' ? (
              <span>도보 {minutes(l.sec)}분</span>
            ) : (
              <span>
                <strong>{l.type === 'SUBWAY' ? l.names[0] : l.names.join(', ')}</strong> {l.from} 승차 → {l.to} 하차
                <span className={styles.muted}>
                  {' '}
                  · {l.stopCount}정거장 · {minutes(l.sec)}분
                </span>
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
