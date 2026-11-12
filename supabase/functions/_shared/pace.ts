// 기본 페이스 규칙. 앱(src/lib/pace.ts)과 Edge Function이 함께 쓴다 (docs/erd.md 결정 4)
export const FALLBACK_PACE_SEC = 483

export type Gender = 'male' | 'female'

export interface DefaultPaceRow {
  gender: Gender | null
  min_age: number | null
  max_age: number | null
  normal_sec_per_km: number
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
