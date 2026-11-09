// 페이스 계산 (단위: 초/km). DB 제약과 같은 범위를 쓴다 (supabase/migrations/..._schema.sql)
export const PACE_MIN_SEC = 120
export const PACE_MAX_SEC = 1200
// 기본 페이스 대체 행 값. default_paces를 못 읽었을 때만 쓴다 (docs/erd.md 결정 4)
export const FALLBACK_PACE_SEC = 483

export type Gender = 'male' | 'female'
export type Level = 'beginner' | 'intermediate' | 'advanced'

export interface DefaultPaceRow {
  gender: Gender | null
  min_age: number | null
  max_age: number | null
  normal_sec_per_km: number
}

export interface PaceLevelRow {
  level: Level
  gender: Gender
  normal_sec_per_km: number
}

/** 분·초 입력을 초로. 비었거나 잘못되면 null */
export function toSeconds(min: string, sec: string): number | null {
  if (min.trim() === '' && sec.trim() === '') return null
  const m = min.trim() === '' ? 0 : Number(min)
  const s = sec.trim() === '' ? 0 : Number(sec)
  if (!Number.isInteger(m) || !Number.isInteger(s) || m < 0 || s < 0 || s > 59) return null
  return m * 60 + s
}

export function splitSeconds(total: number): { min: string; sec: string } {
  const rounded = Math.round(total)
  return { min: String(Math.floor(rounded / 60)), sec: String(rounded % 60).padStart(2, '0') }
}

/** 345 → 5'45" */
export function formatPace(sec: number): string {
  const { min, sec: s } = splitSeconds(sec)
  return `${min}'${s}"`
}

export function parseDistance(km: string): number | null {
  const value = Number(km.trim())
  return km.trim() !== '' && Number.isFinite(value) && value > 0 ? value : null
}

export function paceFromDistanceTime(distanceKm: number, timeSec: number): number | null {
  if (!(distanceKm > 0) || !(timeSec > 0)) return null
  return Math.round(timeSec / distanceKm)
}

export function timeFromDistancePace(distanceKm: number, paceSec: number): number | null {
  if (!(distanceKm > 0) || !(paceSec > 0)) return null
  return Math.round(distanceKm * paceSec)
}

/** 저장 전 검사. 문제가 없으면 null */
export function validatePaces(normalSec: number | null, sprintSec: number | null): string | null {
  if (normalSec === null) return '평소 페이스를 입력해 주세요.'
  const outOfRange = (v: number) => v < PACE_MIN_SEC || v > PACE_MAX_SEC
  const range = `${formatPace(PACE_MIN_SEC)}~${formatPace(PACE_MAX_SEC)}/km`
  if (outOfRange(normalSec)) return `평소 페이스는 ${range} 사이여야 해요.`
  if (sprintSec !== null && outOfRange(sprintSec)) return `전력 페이스는 ${range} 사이여야 해요.`
  if (sprintSec !== null && sprintSec >= normalSec) return '전력 페이스는 평소 페이스보다 빨라야 해요(숫자가 더 작아야 해요).'
  return null
}

export function validateBirthYear(value: string, now = new Date()): string | null {
  if (value.trim() === '') return null
  const year = Number(value)
  if (!Number.isInteger(year) || year < 1900 || year > now.getFullYear()) {
    return `출생 연도는 1900~${now.getFullYear()} 사이로 입력해 주세요.`
  }
  return null
}

/** 연령·성별에 맞는 기본 페이스. 모르면 대체 행(30대 여성 483초) */
export function pickDefaultPace(rows: DefaultPaceRow[], gender: Gender | null, birthYear: number | null, now = new Date()): number {
  const fallback = rows.find((r) => r.gender === null && r.min_age === null && r.max_age === null)?.normal_sec_per_km ?? FALLBACK_PACE_SEC
  if (!gender || !birthYear) return fallback
  const age = now.getFullYear() - birthYear
  const match = rows.find(
    (r) => r.gender === gender && (r.min_age === null || age >= r.min_age) && (r.max_age === null || age <= r.max_age),
  )
  return match?.normal_sec_per_km ?? fallback
}

/** 수준별 평소 페이스. 성별을 모르면 여성 값 (docs/erd.md 결정 4) */
export function pickLevelPace(rows: PaceLevelRow[], level: Level, gender: Gender | null): number | null {
  return rows.find((r) => r.level === level && r.gender === (gender ?? 'female'))?.normal_sec_per_km ?? null
}
