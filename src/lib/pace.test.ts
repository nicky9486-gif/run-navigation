import { describe, expect, it } from 'vitest'
import {
  formatPace,
  paceFromDistanceTime,
  parseDistance,
  pickDefaultPace,
  pickLevelPace,
  splitSeconds,
  timeFromDistancePace,
  toSeconds,
  validateBirthYear,
  validatePaces,
  type DefaultPaceRow,
  type PaceLevelRow,
} from './pace'

describe('toSeconds / splitSeconds / formatPace', () => {
  it('분·초를 초로 바꾼다', () => {
    expect(toSeconds('5', '45')).toBe(345)
    expect(toSeconds('0', '59')).toBe(59)
    expect(toSeconds('6', '')).toBe(360)
  })
  it('비었거나 잘못된 값은 null', () => {
    expect(toSeconds('', '')).toBeNull()
    expect(toSeconds('5', '60')).toBeNull()
    expect(toSeconds('-1', '0')).toBeNull()
    expect(toSeconds('5.5', '0')).toBeNull()
    expect(toSeconds('a', '1')).toBeNull()
  })
  it('초를 분·초로, 표시 형식으로', () => {
    expect(splitSeconds(345)).toEqual({ min: '5', sec: '45' })
    expect(splitSeconds(483)).toEqual({ min: '8', sec: '03' })
    expect(formatPace(483)).toBe(`8'03"`)
  })
})

describe('거리·시간·페이스 계산', () => {
  it('3km 17분 15초 → 5\'45"', () => {
    expect(paceFromDistanceTime(3, 17 * 60 + 15)).toBe(345)
  })
  it('5km를 6\'08"로 → 30분 40초', () => {
    expect(timeFromDistancePace(5, 368)).toBe(1840)
  })
  it('0이나 음수 거리는 계산하지 않는다', () => {
    expect(paceFromDistanceTime(0, 600)).toBeNull()
    expect(timeFromDistancePace(-1, 300)).toBeNull()
  })
  it('거리 입력 파싱', () => {
    expect(parseDistance('1.5')).toBe(1.5)
    expect(parseDistance('')).toBeNull()
    expect(parseDistance('0')).toBeNull()
    expect(parseDistance('abc')).toBeNull()
  })
})

describe('validatePaces', () => {
  it('정상 값은 통과', () => {
    expect(validatePaces(345, 290)).toBeNull()
    expect(validatePaces(345, null)).toBeNull()
  })
  it('평소 페이스는 필수', () => {
    expect(validatePaces(null, null)).toMatch(/평소 페이스를 입력/)
  })
  it('범위 밖은 거부 (120~1200초)', () => {
    expect(validatePaces(119, null)).toMatch(/평소 페이스는/)
    expect(validatePaces(1201, null)).toMatch(/평소 페이스는/)
    expect(validatePaces(345, 100)).toMatch(/전력 페이스는/)
  })
  it('전력이 평소보다 느리거나 같으면 거부', () => {
    expect(validatePaces(345, 345)).toMatch(/빨라야/)
    expect(validatePaces(345, 400)).toMatch(/빨라야/)
  })
})

describe('validateBirthYear', () => {
  const now = new Date('2026-11-10')
  it('빈 값과 정상 값은 통과', () => {
    expect(validateBirthYear('', now)).toBeNull()
    expect(validateBirthYear('2003', now)).toBeNull()
  })
  it('범위 밖은 거부', () => {
    expect(validateBirthYear('1899', now)).not.toBeNull()
    expect(validateBirthYear('2027', now)).not.toBeNull()
    expect(validateBirthYear('20.5', now)).not.toBeNull()
  })
})

describe('기본 페이스·수준 페이스 고르기', () => {
  const defaults: DefaultPaceRow[] = [
    { gender: 'male', min_age: 20, max_age: 29, normal_sec_per_km: 400 },
    { gender: 'female', min_age: 30, max_age: 39, normal_sec_per_km: 483 },
    { gender: 'male', min_age: 60, max_age: null, normal_sec_per_km: 488 },
    { gender: null, min_age: null, max_age: null, normal_sec_per_km: 483 },
  ]
  const now = new Date('2026-11-10')
  it('연령·성별 칸을 찾는다', () => {
    expect(pickDefaultPace(defaults, 'male', 2003, now)).toBe(400)
    expect(pickDefaultPace(defaults, 'male', 1950, now)).toBe(488)
  })
  it('모르면 대체 행', () => {
    expect(pickDefaultPace(defaults, null, 2003, now)).toBe(483)
    expect(pickDefaultPace(defaults, 'male', null, now)).toBe(483)
    expect(pickDefaultPace([], null, null, now)).toBe(483)
  })
  it('수준 페이스는 성별을 모르면 여성 값', () => {
    const levels: PaceLevelRow[] = [
      { level: 'intermediate', gender: 'female', normal_sec_per_km: 368 },
      { level: 'intermediate', gender: 'male', normal_sec_per_km: 322 },
    ]
    expect(pickLevelPace(levels, 'intermediate', 'male')).toBe(322)
    expect(pickLevelPace(levels, 'intermediate', null)).toBe(368)
    expect(pickLevelPace(levels, 'advanced', null)).toBeNull()
  })
})
