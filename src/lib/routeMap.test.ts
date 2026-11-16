import { describe, expect, it } from 'vitest'
import type { RouteOption } from '../../supabase/functions/_shared/kakao.ts'
import { boardingStops, LEG_COLOR, routeLines } from './routeMap'

const route: RouteOption = {
  totalSec: 4200,
  fare: 3400,
  transfers: 1,
  walkSec: 60,
  legs: [
    { type: 'BUS', names: ['8200'], busType: '직행', from: '아주대삼거리', to: '영통입구', sec: 660, stopCount: 9, path: [[127.04, 37.27], [127.07, 37.25]] },
    { type: 'WALK', names: [], busType: null, from: '', to: '', sec: 60, stopCount: 0, path: [[127.07, 37.25], [127.071, 37.251]] },
    { type: 'BUS', names: ['1112'], busType: '일반', from: '영통입구', to: '석촌호수', sec: 2880, stopCount: 20, path: [[127.071, 37.251], [127.1, 37.5]] },
  ],
}

describe('고른 경로를 지도에', () => {
  const lines = routeLines(route, [127.0441, 37.2747], [127.106, 37.5099])
  it('출발지·목적지는 점선으로 잇고, 구간마다 색을 다르게', () => {
    expect(lines).toHaveLength(5)
    expect(lines[0]).toEqual({ points: [[127.0441, 37.2747], [127.04, 37.27]], color: LEG_COLOR.walk, dashed: true })
    expect(lines[1].color).toBe(LEG_COLOR.red) // 직행 = 빨간 버스
    expect(lines[2].dashed).toBe(true) // 환승 도보
    expect(lines[3].color).toBe(LEG_COLOR.green)
    expect(lines[4].points.at(-1)).toEqual([127.106, 37.5099])
  })
  it('타는 정류장마다 마커', () => {
    expect(boardingStops(route).map((s) => s.title)).toEqual(['아주대삼거리 승차 (8200)', '영통입구 승차 (1112)'])
  })
})
