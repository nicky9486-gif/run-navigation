import { describe, expect, it } from 'vitest'
import { lateBySec, requiredPaceForTarget, runEtaSec, todayAt } from './runEta'

describe('러닝 탭 계산', () => {
  it('3.2km를 5\'45"로, 횡단보도 2개 → 18분 40초 + 88초', () => {
    expect(runEtaSec(3200, 345, 2)).toBe(1104 + 88)
  })
  it('횡단보도가 없으면 거리 × 페이스만', () => {
    expect(runEtaSec(1000, 300, 0)).toBe(300)
  })
})

describe('목표 시간 역계산', () => {
  const now = Date.parse('2026-11-12T05:00:00Z')
  it('20분 뒤 도착, 3.2km, 횡단보도 2개 → 필요 페이스', () => {
    expect(requiredPaceForTarget(3200, 2, now + 20 * 60000, now)).toBe(Math.floor((1200 - 88) / 3.2))
  })
  it('남은 시간이 대기보다 짧으면 null', () => {
    expect(requiredPaceForTarget(1000, 2, now + 60000, now)).toBeNull()
    expect(requiredPaceForTarget(1000, 0, now - 1000, now)).toBeNull()
  })
  it('평소면 늦고 전력이면 일찍', () => {
    const target = now + 20 * 60000
    expect(lateBySec(3200, 400, 2, target, now)).toBe(1280 + 88 - 1200)
    expect(lateBySec(3200, 300, 2, target, now)).toBeLessThan(0)
  })
  it('"14:20"을 오늘 시각으로', () => {
    const base = new Date(2026, 10, 12, 9, 0)
    expect(new Date(todayAt('14:20', base)!).getHours()).toBe(14)
    expect(todayAt('25:00', base)).toBeNull()
    expect(todayAt('abc', base)).toBeNull()
  })
})
