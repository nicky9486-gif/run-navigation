import { describe, expect, it } from 'vitest'
import { etaErrorPercent, formatCountdown, formatDistance, formatDuration, minutesBetween, secondsUntil } from './format'

describe('표시용 시간 계산', () => {
  it('카운트다운', () => {
    expect(formatCountdown(432)).toBe('7:12')
    expect(formatCountdown(59.9)).toBe('0:59')
    expect(formatCountdown(-5)).toBe('0:00')
  })
  it('소요 시간', () => {
    expect(formatDuration(408)).toBe('6분 48초')
    expect(formatDuration(45)).toBe('45초')
    expect(formatDuration(-1)).toBe('0초')
  })
  it('두 시각 차이(분)', () => {
    expect(minutesBetween('2026-11-12T05:52:00Z', '2026-11-12T05:31:00Z')).toBe(-21)
  })
  it('남은 초', () => {
    expect(secondsUntil('2026-11-12T05:00:10Z', Date.parse('2026-11-12T05:00:00Z'))).toBe(10)
  })
  it('ETA 오차', () => {
    expect(etaErrorPercent(408, 390)).toBe(4.6)
    expect(etaErrorPercent(360, 400)).toBe(-10)
    expect(etaErrorPercent(100, 0)).toBeNull()
  })
  it('거리', () => {
    expect(formatDistance(1320)).toBe('1.3km')
    expect(formatDistance(450)).toBe('450m')
  })
})
