import { formatClock, formatCountdown, formatDistance, minutesBetween } from '../lib/format'
import { formatPace } from '../lib/pace'
import type { JudgeMode, Recommendation } from '../recommend/api'
import { useCountdown } from '../recommend/useCountdown'
import styles from '../styles/Transit.module.css'

interface Props {
  rec: Recommendation
  mode: JudgeMode
  busy: boolean
  onMode: (mode: JudgeMode) => void
  onRun: () => void
  onRefresh: () => void
}

const MODE_LABEL: Record<JudgeMode, string> = { normal: '평소 페이스', sprint: '전력 페이스' }

export function RecommendationCard({ rec, mode, busy, onMode, onRun, onRefresh }: Props) {
  const left = useCountdown(rec.bus_arrival_at)
  const stop = rec.bus_stops?.name ?? '정류장'
  const gained = rec.baseline_arrival_at && rec.recommended_arrival_at ? minutesBetween(rec.baseline_arrival_at, rec.recommended_arrival_at) : null
  const passed = left !== null && left <= 0

  const toggle = (
    <fieldset className={styles.toggle}>
      <legend>판단 기준</legend>
      <div className={styles.toggleRow}>
        {(['normal', 'sprint'] as const).map((m) => (
          <button key={m} type="button" className={styles.toggleButton} aria-pressed={mode === m} disabled={busy} onClick={() => onMode(m)}>
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>
    </fieldset>
  )

  if (!rec.is_recommended) {
    return (
      <section className={styles.cardNo} aria-labelledby="norec-title">
        <h2 id="norec-title" className={styles.cardTitle}>
          지금은 뛰어도 더 빠른 버스가 없어요
        </h2>
        <p className={styles.muted}>
          가장 가까웠던 후보: {stop} {formatDistance(rec.run_distance_m)} · {rec.route_name}번 {left !== null && !passed ? `${formatCountdown(left)} 후` : '도착'}.{' '}
          {rec.required_pace_sec === null
            ? '버스가 너무 곧 와서 어떤 페이스로도 닿기 어려워요.'
            : rec.required_pace_sec >= rec.judge_pace_sec
              ? '뛰면 탈 수는 있지만 기존 경로보다 빨리 도착하지 않아요.'
              : `필요 페이스 ${formatPace(rec.required_pace_sec)}/km가 내 ${MODE_LABEL[mode]}(${formatPace(rec.judge_pace_sec)})보다 빨라요.`}
        </p>
        <p className={styles.muted}>기존 경로를 그대로 이용하세요.</p>
        {toggle}
      </section>
    )
  }

  return (
    <article className={styles.card} aria-labelledby="rec-title">
      <h2 id="rec-title" className={styles.cardTitle}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
        </svg>
        뛰면 더 빨라요
      </h2>
      <p className={styles.route}>
        {stop} {formatDistance(rec.run_distance_m)} · <strong>{rec.route_name}번</strong>{' '}
        <time dateTime={rec.bus_arrival_at}>{passed ? '도착했을 수 있어요' : `${formatCountdown(left ?? 0)} 후`}</time>
      </p>
      <dl className={styles.metrics}>
        <div className={styles.metric}>
          <dt>필요 페이스</dt>
          <dd>{rec.required_pace_sec !== null ? `${formatPace(rec.required_pace_sec)}/km` : '-'}</dd>
        </div>
        <div className={styles.metric}>
          <dt>여유</dt>
          <dd>{Math.max(0, Math.round(rec.margin_sec / 60))}분</dd>
        </div>
        <div className={styles.metric}>
          <dt>도착</dt>
          <dd>
            {rec.recommended_arrival_at ? <time dateTime={rec.recommended_arrival_at}>{formatClock(rec.recommended_arrival_at)}</time> : '-'}
            {gained !== null && gained < 0 && ` (${gained}분)`}
          </dd>
        </div>
        <div className={styles.metric}>
          <dt>횡단보도</dt>
          <dd>{rec.crosswalk_count}개 · 대기 포함</dd>
        </div>
      </dl>
      {toggle}
      {passed ? (
        <button type="button" className={styles.primary} onClick={onRefresh}>
          버스 정보 다시 계산
        </button>
      ) : (
        <button type="button" className={styles.primary} disabled={busy} onClick={onRun}>
          {busy ? '처리 중…' : '이 정류장으로 뛰기'}
        </button>
      )}
      <p className={styles.muted}>
        {MODE_LABEL[mode]} {formatPace(rec.judge_pace_sec)}/km 기준
        {rec.pace_source === 'default' ? '(기본 페이스)' : ''} · 버스 도착 1분 전 정류장 도착으로 계산했어요
      </p>
    </article>
  )
}
