import { FunctionsHttpError } from '@supabase/supabase-js'
import type { LiveRouteOption } from '../../supabase/functions/_shared/kakao.ts'
import { supabase } from '../lib/supabase'

export type JudgeMode = 'normal' | 'sprint'

export interface Recommendation {
  id: string
  search_id: string | null
  station_id: string
  route_name: string
  bus_arrival_at: string
  run_distance_m: number
  pace_source: 'user' | 'default'
  judge_mode: JudgeMode
  judge_pace_sec: number
  predicted_run_sec: number
  crosswalk_count: number
  expected_wait_sec: number
  required_pace_sec: number | null
  margin_sec: number
  baseline_arrival_at: string | null
  recommended_arrival_at: string | null
  is_recommended: boolean
  bus_stops: { name: string; lat?: number; lng?: number } | null
}

export interface TripResult {
  run_started_at: string
  arrived_at: string | null
  boarded: boolean | null
  reported_at: string | null
}

export interface RecommendInput {
  clientRequestId: string
  origin: { lat: number; lng: number }
  dest: { lat: number; lng: number; name: string; placeId?: string }
  judgeMode: JudgeMode
  searchId?: string
}

export interface RecommendResult {
  searchId: string
  recommendation: Recommendation | null
  reason?: 'no_bus_candidates' | 'no_live_arrivals'
  /** 카카오 대중교통 경로 목록 (첫 버스 대기 포함 실제 도착 순) */
  routes?: LiveRouteOption[]
  /** 출발지 → 추천(또는 가장 아까운) 정류장 도보 경로 [경도, 위도] */
  runPath?: [number, number][]
}

/** 서버가 돌려준 에러 코드(unauthorized, sprint_pace_missing, upstream_error …)를 그대로 담는다 */
export class RecommendError extends Error {
  code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

export async function requestRecommendation(input: RecommendInput): Promise<RecommendResult> {
  const { data, error } = await supabase.functions.invoke<RecommendResult>('recommend', { body: input })
  if (error) {
    let code = 'network_error'
    if (error instanceof FunctionsHttpError) {
      code = await error.context
        .json()
        .then((b: { error?: string }) => b.error ?? 'unknown')
        .catch(() => 'unknown')
    }
    throw new RecommendError(code)
  }
  if (!data) throw new RecommendError('unknown')
  return data
}

export interface LiveArrival {
  routeName: string
  /** 도착까지 초. null이면 운행 정보 없음 */
  predictSec: number | null
}

/** 정류장의 해당 노선들 실시간 도착 (경기도 정류장만, 서울 정류장은 빈 목록) */
export async function requestArrivals(stop: { name: string; lat: number; lng: number }, routeNames: string[]): Promise<LiveArrival[]> {
  const { data, error } = await supabase.functions.invoke<{ arrivals: LiveArrival[] }>('arrival', { body: { stop, routeNames } })
  if (error || !data) throw new RecommendError('arrival_failed')
  return data.arrivals
}

const SELECT = '*, bus_stops(name, lat, lng)'

export async function loadRun(recommendationId: string): Promise<{ recommendation: Recommendation; trip: TripResult | null }> {
  const [rec, trip] = await Promise.all([
    supabase.from('recommendations').select(SELECT).eq('id', recommendationId).single(),
    supabase.from('trip_results').select('run_started_at, arrived_at, boarded, reported_at').eq('recommendation_id', recommendationId).maybeSingle(),
  ])
  if (rec.error) throw rec.error
  if (trip.error) throw trip.error
  return { recommendation: rec.data as Recommendation, trip: trip.data as TripResult | null }
}

async function rpc(name: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc(name, args)
  if (error) throw error
}

// 세 RPC 모두 멱등이라 같은 요청을 다시 보내도 결과가 같다 (마이그레이션 0005)
export const startRun = (id: string) => rpc('start_run', { p_recommendation_id: id })
export const markArrived = (id: string) => rpc('mark_arrived', { p_recommendation_id: id })
export const reportResult = (id: string, boarded: boolean) => rpc('report_result', { p_recommendation_id: id, p_boarded: boarded })
