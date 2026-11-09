import { describe, expect, it } from 'vitest'
import { emptyFields, paceSecondsOf, recompute, withPace } from './paceFields'

describe('계산기 자동 계산', () => {
  it('거리 + 시간 → 페이스', () => {
    const f = recompute({ ...emptyFields('3'), timeMin: '17', timeSec: '15' }, 'time')
    expect([f.paceMin, f.paceSec]).toEqual(['5', '45'])
  })
  it('거리 + 페이스 → 시간', () => {
    const f = recompute({ ...emptyFields('5'), paceMin: '6', paceSec: '08' }, 'pace')
    expect([f.timeMin, f.timeSec]).toEqual(['30', '40'])
  })
  it('시간이 있을 때 거리를 바꾸면 페이스를 다시 계산', () => {
    const start = { ...emptyFields('3'), timeMin: '17', timeSec: '15', paceMin: '5', paceSec: '45' }
    const f = recompute({ ...start, distance: '5' }, 'distance')
    expect([f.paceMin, f.paceSec]).toEqual(['3', '27'])
  })
  it('시간이 비었을 때 거리를 바꾸면 페이스로 시간을 채움', () => {
    const f = recompute({ ...emptyFields('2'), paceMin: '5', paceSec: '00' }, 'distance')
    expect([f.timeMin, f.timeSec]).toEqual(['10', '00'])
  })
  it('거리가 없으면 아무것도 계산하지 않음', () => {
    const start = { ...emptyFields(''), timeMin: '10', timeSec: '00' }
    expect(recompute(start, 'time')).toEqual(start)
  })
  it('withPace: 수준 값 채우기', () => {
    const f = withPace(emptyFields('5'), 437)
    expect(f).toMatchObject({ paceMin: '7', paceSec: '17', timeMin: '36', timeSec: '25' })
    expect(paceSecondsOf(f)).toBe(437)
  })
  it('페이스 칸이 비면 null', () => {
    expect(paceSecondsOf(emptyFields('1'))).toBeNull()
  })
})
