// 러닝 탭·목표 시간 역계산. 횡단보도 대기 상수는 서버 추천과 같은 값을 쓴다
import { CROSSWALK_MEAN_SEC } from '../../supabase/functions/_shared/config.ts'

export { CROSSWALK_MEAN_SEC }

/** 러닝 예상 시간(초) = 거리 × 페이스 + 횡단보도 평균 대기 */
export function runEtaSec(distanceM: number, paceSec: number, crosswalks: number): number {
  return Math.round((distanceM / 1000) * paceSec) + crosswalks * CROSSWALK_MEAN_SEC
}

/** 목표 시각에 도착하려면 필요한 페이스(초/km). 남은 시간이 횡단보도 대기보다 짧으면 null */
export function requiredPaceForTarget(distanceM: number, crosswalks: number, targetMs: number, nowMs: number): number | null {
  const km = distanceM / 1000
  const available = (targetMs - nowMs) / 1000 - crosswalks * CROSSWALK_MEAN_SEC
  if (!(km > 0) || available <= 0) return null
  return Math.floor(available / km)
}

/** 이 페이스로 뛰면 목표보다 몇 초 늦는지(음수면 일찍 도착) */
export function lateBySec(distanceM: number, paceSec: number, crosswalks: number, targetMs: number, nowMs: number): number {
  return Math.round((nowMs + runEtaSec(distanceM, paceSec, crosswalks) * 1000 - targetMs) / 1000)
}

/** "14:20" → 오늘 그 시각(ms). 형식이 틀리면 null */
export function todayAt(hhmm: string, now: Date): number | null {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  const d = new Date(now)
  d.setHours(h, min, 0, 0)
  return d.getTime()
}
