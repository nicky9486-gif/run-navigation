// 화면 표시용 시간 계산. 시각은 브라우저 시간대(한국)로 보여준다.

/** 남은 초 → "7:12" (음수는 0:00) */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** 초 → "6분 48초" / "45초" */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const m = Math.floor(s / 60)
  return m > 0 ? `${m}분 ${s % 60}초` : `${s}초`
}

/** ISO 시각 → "14:31" */
export function formatClock(iso: string): string {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 두 시각의 차이(분, 반올림). 앞의 것이 빠르면 음수 */
export function minutesBetween(fromIso: string, toIso: string): number {
  return Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000)
}

/** 지금부터 iso까지 남은 초 */
export function secondsUntil(iso: string, now = Date.now()): number {
  return (new Date(iso).getTime() - now) / 1000
}

/** 실제 vs 예상 오차 비율(%) 소수 한 자리. 예상이 0이면 null */
export function etaErrorPercent(actualSec: number, predictedSec: number): number | null {
  if (!(predictedSec > 0)) return null
  return Math.round(((actualSec - predictedSec) / predictedSec) * 1000) / 10
}

/** 1320 → "1.3km", 450 → "450m" */
export function formatDistance(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1)}km` : `${Math.round(m)}m`
}
