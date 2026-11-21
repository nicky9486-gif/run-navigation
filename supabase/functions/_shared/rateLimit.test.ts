import { describe, expect, it, vi } from 'vitest'

vi.mock('npm:@supabase/supabase-js@2.115.0', () => ({}))
const { memoryLimiter, overLimit, SEARCH_LIMITS } = await import('./rateLimit.ts')

describe('사용자별 호출 제한', () => {
  const now = Date.parse('2026-11-22T12:00:00Z')
  it('1분에 10번째까지는 통과, 그다음은 막는다', () => {
    const nine = Array.from({ length: 9 }, (_, i) => now - i * 1000)
    expect(overLimit(nine, now, SEARCH_LIMITS)).toBe(false)
    expect(overLimit([...nine, now - 30_000], now, SEARCH_LIMITS)).toBe(true)
  })
  it('1분이 지난 호출은 분당 한도에서 빠지지만 시간당 한도(60)에는 남는다', () => {
    const spread = Array.from({ length: 59 }, (_, i) => now - 61_000 - i * 50_000)
    expect(overLimit(spread, now, SEARCH_LIMITS)).toBe(false)
    expect(overLimit([...spread, now - 61_000], now, SEARCH_LIMITS)).toBe(true)
  })
  it('메모리 제한은 사용자마다 따로 세고, 막힌 호출은 세지 않는다', () => {
    const allow = memoryLimiter([{ ms: 60_000, max: 2 }])
    expect([allow('a', now), allow('a', now + 1), allow('a', now + 2), allow('b', now + 3)]).toEqual([false, false, true, false])
    expect(allow('a', now + 60_001)).toBe(false) // 1분 뒤 다시 허용
  })
})
