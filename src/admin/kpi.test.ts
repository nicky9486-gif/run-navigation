import { describe, expect, it, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({ supabase: {} }))
const { kstDate, kstRange, percent } = await import('./kpi')

describe('kstRange', () => {
  it('한국 날짜 양 끝을 포함하는 [from, to) UTC 범위', () => {
    expect(kstRange('2026-11-01', '2026-11-07')).toEqual({ from: '2026-10-31T15:00:00.000Z', to: '2026-11-07T15:00:00.000Z' })
  })
  it('월말을 넘긴다', () => {
    expect(kstRange('2026-11-30', '2026-11-30').to).toBe('2026-11-30T15:00:00.000Z')
  })
})

describe('kstDate', () => {
  it('UTC로는 전날이어도 한국 날짜를 쓴다', () => {
    const now = Date.parse('2026-11-11T16:30:00Z') // 한국 11-12 01:30
    expect(kstDate(0, now)).toBe('2026-11-12')
    expect(kstDate(6, now)).toBe('2026-11-06')
  })
})

describe('percent', () => {
  it('소수 첫째 자리, 값 없으면 대시', () => {
    expect(percent(0.8333)).toBe('83.3%')
    expect(percent(null)).toBe('—')
  })
})
