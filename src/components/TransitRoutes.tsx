import { useState } from 'react'
import type { RouteLeg, RouteOption } from '../../supabase/functions/_shared/kakao.ts'
import { formatClock } from '../lib/format'
import styles from '../styles/Transit.module.css'

// 버스 색은 수도권 표기 관례: 빨강 직행·광역, 파랑 간선·좌석, 초록 일반·지선·마을
const RED = new Set(['직행', '광역', '급행'])
const BLUE = new Set(['간선', '좌석'])

function chipClass(leg: RouteLeg): string {
  if (leg.type === 'SUBWAY') return styles.chipSubway
  if (leg.busType && RED.has(leg.busType)) return styles.chipRed
  if (leg.busType && BLUE.has(leg.busType)) return styles.chipBlue
  return styles.chipGreen
}

const minutes = (sec: number) => Math.max(1, Math.round(sec / 60))

/** 카카오 대중교통 경로 목록 (지도 앱의 길찾기 결과처럼). 빠른 순, 처음엔 5개만 */
export function TransitRoutes({ routes }: { routes: RouteOption[] }) {
  const [all, setAll] = useState(false)
  // 도착 예정은 목록을 처음 그린 시각 기준으로 한 번만 계산한다
  const [openedAt] = useState(() => Date.now())
  if (routes.length === 0) return null
  const shown = all ? routes : routes.slice(0, 5)

  return (
    <section aria-labelledby="routes-title">
      <h2 id="routes-title" className={styles.recentTitle}>
        대중교통 경로
      </h2>
      <ol className={styles.routeList}>
        {shown.map((r, i) => {
          const rides = r.legs.filter((l) => l.type !== 'WALK')
          const arrival = new Date(openedAt + r.totalSec * 1000).toISOString()
          return (
            <li key={i} className={styles.routeItem}>
              <p className={styles.routeHead}>
                <strong>{minutes(r.totalSec)}분</strong>
                <span className={styles.muted}>
                  <time dateTime={arrival}>{formatClock(arrival)}</time> 도착 · 환승 {r.transfers}회 · 도보 {minutes(r.walkSec)}분
                  {r.fare ? ` · ${r.fare.toLocaleString('ko-KR')}원` : ''}
                </span>
              </p>
              <ul className={styles.chips} aria-label="타는 순서">
                {rides.map((l, j) => (
                  <li key={j} className={`${styles.chip} ${chipClass(l)}`}>
                    {l.type === 'SUBWAY' ? l.names[0] : l.names.join(' · ')}
                  </li>
                ))}
              </ul>
              {rides[0] && (
                <p className={styles.muted}>
                  {rides[0].from} 승차 · {rides.at(-1)!.to} 하차
                </p>
              )}
            </li>
          )
        })}
      </ol>
      {routes.length > 5 && !all && (
        <button type="button" className={styles.linkButton} onClick={() => setAll(true)}>
          경로 {routes.length - 5}개 더 보기
        </button>
      )}
    </section>
  )
}
