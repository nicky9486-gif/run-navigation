import { supabase } from '../lib/supabase'

interface Breakdown {
  reported: number
  boarding_success_rate: number | null
}

/** RPC admin_kpi 응답 (supabase/migrations/20261109000005) */
export interface Kpi {
  runs_started: number
  runs_reported: number
  boarding_success_rate: number | null
  /** 이상치(예측의 30% 미만·3배 초과)를 뺀 평균 (supabase/migrations/20261130000002) */
  mean_abs_eta_error_ratio: number | null
  eta_included: number
  eta_excluded: number
  by_judge_mode: (Breakdown & { judge_mode: 'normal' | 'sprint' })[]
  by_pace_source: (Breakdown & { pace_source: 'user' | 'default' })[]
  by_crosswalk_count: (Breakdown & { crosswalk_count: number })[]
  searches_by_mode: Partial<Record<'transfer' | 'run_eta' | 'target_time', number>>
  active_users: number
  revisit_rate: number | null
  users_total: number
  users_anonymous: number
  users_by_provider: Record<string, number>
}

/** 기획서 KPI 목표 (인수인계 7장) */
export const TARGET = { boardingSuccess: 0.8, etaError: 0.1 }

/** 'YYYY-MM-DD' 두 개(한국 날짜, 양 끝 포함)를 RPC 범위 [from, to)로 바꾼다 */
export function kstRange(fromDate: string, toDate: string): { from: string; to: string } {
  const end = new Date(`${toDate}T00:00:00+09:00`)
  end.setUTCDate(end.getUTCDate() + 1)
  return { from: new Date(`${fromDate}T00:00:00+09:00`).toISOString(), to: end.toISOString() }
}

/** 오늘부터 days일 전까지의 한국 날짜 'YYYY-MM-DD' */
export function kstDate(daysAgo = 0, now = Date.now()): string {
  return new Date(now + 9 * 3600_000 - daysAgo * 86400_000).toISOString().slice(0, 10)
}

export const percent = (ratio: number | null) => (ratio === null ? '—' : `${Math.round(ratio * 1000) / 10}%`)

export async function isAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_admin')
  if (error) throw error
  return data === true
}

export async function loadKpi(fromDate: string, toDate: string): Promise<Kpi> {
  const { from, to } = kstRange(fromDate, toDate)
  const { data, error } = await supabase.rpc('admin_kpi', { p_from: from, p_to: to })
  if (error) throw error
  return data as Kpi
}
