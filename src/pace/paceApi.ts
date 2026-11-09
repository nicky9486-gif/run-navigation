import { supabase } from '../lib/supabase'
import type { DefaultPaceRow, Gender, Level, PaceLevelRow } from '../lib/pace'

export interface PaceProfile {
  level: Level | null
  normal_sec_per_km: number
  sprint_sec_per_km: number | null
  source: 'level' | 'manual'
}

export interface PaceData {
  levels: PaceLevelRow[]
  defaults: DefaultPaceRow[]
  pace: PaceProfile | null
  birthYear: number | null
  gender: Gender | null
}

export async function loadPaceData(userId: string): Promise<PaceData> {
  const [levels, defaults, pace, profile] = await Promise.all([
    supabase.from('pace_levels').select('level, gender, normal_sec_per_km'),
    supabase.from('default_paces').select('gender, min_age, max_age, normal_sec_per_km'),
    supabase.from('pace_profiles').select('level, normal_sec_per_km, sprint_sec_per_km, source').eq('user_id', userId).maybeSingle(),
    supabase.from('profiles').select('birth_year, gender').eq('id', userId).maybeSingle(),
  ])
  const failed = [levels, defaults, pace, profile].find((r) => r.error)
  if (failed?.error) throw failed.error
  return {
    levels: (levels.data ?? []) as PaceLevelRow[],
    defaults: (defaults.data ?? []) as DefaultPaceRow[],
    pace: (pace.data as PaceProfile | null) ?? null,
    birthYear: (profile.data?.birth_year as number | null) ?? null,
    gender: (profile.data?.gender as Gender | null) ?? null,
  }
}

export interface PaceInput {
  level: Level | null
  normalSec: number
  sprintSec: number | null
  source: 'level' | 'manual'
  birthYear: number | null
  gender: Gender | null
}

/** 같은 값을 여러 번 저장해도 결과가 같다(upsert). 비익명 사용자만 RLS를 통과한다. */
export async function savePace(userId: string, input: PaceInput): Promise<void> {
  const now = new Date().toISOString()
  const { error: paceError } = await supabase.from('pace_profiles').upsert(
    {
      user_id: userId,
      level: input.level,
      normal_sec_per_km: input.normalSec,
      sprint_sec_per_km: input.sprintSec,
      source: input.source,
      updated_at: now,
    },
    { onConflict: 'user_id' },
  )
  if (paceError) throw paceError
  const { error: profileError } = await supabase
    .from('profiles')
    .update({ birth_year: input.birthYear, gender: input.gender, updated_at: now })
    .eq('id', userId)
  if (profileError) throw profileError
}
