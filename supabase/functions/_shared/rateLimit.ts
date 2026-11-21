// 사용자별 호출 제한. 한 사용자가 반복 호출해 카카오·경기도 API 일일 한도를 다 써 버리는 것(모두가 못 쓰게 되는 상황)을 막는다
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.115.0'

export interface Window {
  ms: number
  max: number
}

// 추천·도보 경로: 새 검색 기준. 사람이 쓰는 속도보다 넉넉하게 잡았다
export const SEARCH_LIMITS: Window[] = [
  { ms: 60_000, max: 10 },
  { ms: 3_600_000, max: 60 },
]

// 실시간 도착 조회(경로 목록에서 누를 때): 검색보다 자주 눌러도 되도록
export const ARRIVAL_LIMITS: Window[] = [{ ms: 60_000, max: 30 }]

/** 최근 호출 시각들(ms)이 어느 창이든 한도에 도달했으면 true. 이번 호출을 더하기 전 기준 */
export function overLimit(times: number[], now: number, windows: Window[]): boolean {
  return windows.some((w) => times.filter((t) => t > now - w.ms).length >= w.max)
}

/** 이 사용자가 최근 새로 연 검색 수로 판단한다 (searches_user_recent_idx 인덱스 사용) */
export async function searchLimitReached(db: SupabaseClient, userId: string, now = Date.now()): Promise<boolean> {
  const longest = Math.max(...SEARCH_LIMITS.map((w) => w.ms))
  const longestMax = Math.max(...SEARCH_LIMITS.map((w) => w.max))
  const { data, error } = await db
    .from('searches')
    .select('created_at')
    .eq('user_id', userId)
    .gt('created_at', new Date(now - longest).toISOString())
    .order('created_at', { ascending: false })
    .limit(longestMax)
  if (error) throw error
  return overLimit((data ?? []).map((r) => Date.parse(r.created_at as string)), now, SEARCH_LIMITS)
}

/**
 * 기록을 남기지 않는 호출용. 함수 인스턴스 메모리에서 센다.
 * shortcut: 인스턴스가 여러 개 뜨거나 새로 뜨면 따로 센다(느슨한 제한). 남용이 보이면 DB 테이블로 옮긴다
 */
export function memoryLimiter(windows: Window[]) {
  const calls = new Map<string, number[]>()
  const longest = Math.max(...windows.map((w) => w.ms))
  return (key: string, now = Date.now()): boolean => {
    const recent = (calls.get(key) ?? []).filter((t) => t > now - longest)
    if (overLimit(recent, now, windows)) {
      calls.set(key, recent)
      return true
    }
    recent.push(now)
    calls.set(key, recent)
    return false
  }
}
