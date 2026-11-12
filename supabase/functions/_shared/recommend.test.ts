import { describe, expect, it } from 'vitest'
import { chooseBest, pickCandidates, rideFraction } from './candidates.ts'
import arrivalFixture from './fixtures/gg_arrival_ajou.json'
import aroundFixture from './fixtures/gg_station_around_ajou.json'
import transitFixture from './fixtures/transit_ajou_suwonstn.json'
import walkNone from './fixtures/walk_no_crosswalk.json'
import walkOne from './fixtures/walk_one_crosswalk.json'
import walkTwo from './fixtures/walk_two_crosswalks.json'
import { listFrom, matchStation, parseArrivals, parseStations, type RouteStation } from './gyeonggi.ts'
import { judge } from './judge.ts'
import { crosswalksIn, parseTransit, parseWalk, thinPath } from './kakao.ts'

describe('카카오 대중교통 해석 (아주대 → 수원역, 스파이크 S2 응답)', () => {
  const t = parseTransit(transitFixture)
  it('기존 경로는 가장 빠른 경로의 소요시간', () => {
    expect(t.baselineSec).toBe(1930)
  })
  it('경로마다 첫 버스 구간: 탑승 정류장, 같은 구간 노선들, 탑승 후 소요', () => {
    // 경로 15개 중 (탑승 정류장, 노선 묶음)이 같은 것은 한 번만 → 12개. 탑승 정류장은 4곳
    expect(t.busLegs).toHaveLength(12)
    expect(new Set(t.busLegs.map((l) => l.boardName))).toEqual(
      new Set(['아주대.아주대학교병원', '우만동선경아파트', '창현고교.아주대학교.유신고교', '아주대삼거리']),
    )
    expect(t.busLegs[0].boardName).toBe('아주대.아주대학교병원')
    expect(t.busLegs[0].routeNames).toEqual(expect.arrayContaining(['13-4', '720-2', '11-1', '32-4']))
    expect(t.busLegs[1].routeNames).toEqual(expect.arrayContaining(['202', '4500']))
    expect(t.busLegs[0].afterBoardingSec).toBeGreaterThan(0)
  })
  it('응답이 비면 빈 결과', () => {
    expect(parseTransit({ status: 'NO_RESULTS' })).toEqual({ baselineSec: null, busLegs: [] })
  })
})

describe('횡단보도 파싱 (스파이크 S6 응답)', () => {
  it('안내문 한 줄', () => {
    expect(crosswalksIn('아주대정문삼거리에서 2개의 횡단보도 이용')).toBe(2)
    expect(crosswalksIn('파리바게뜨까지 횡단보도 이용')).toBe(1)
    expect(crosswalksIn('105m 이동')).toBe(0)
  })
  it('도보 경로 전체', () => {
    expect(parseWalk(walkTwo)).toMatchObject({ distanceM: 523, timeSec: 471, crosswalkCount: 2 })
    expect(parseWalk(walkOne)).toMatchObject({ distanceM: 454, timeSec: 445, crosswalkCount: 1 })
    expect(parseWalk(walkNone)).toMatchObject({ distanceM: 217, crosswalkCount: 0 })
    expect(parseWalk({ status: 'ROUTE_RESULT_NOT_FOUND' })).toBeNull()
    expect(parseWalk({ status: 'TOO_FAR_AWAY', route: { properties: { totalDistance: 0 } } })).toBeNull()
    expect(parseWalk({ status: 'OK', route: { properties: { totalDistance: 0 } } })).toBeNull()
  })
  it('지도용 경로: 출발점부터 시작하고 점 개수 제한', () => {
    const w = parseWalk(walkOne)!
    expect(w.path[0]).toEqual([127.031445, 37.261497])
    expect(w.path.length).toBeGreaterThan(3)
    const many = Array.from({ length: 1000 }, (_, i) => [127 + i / 1e4, 37] as [number, number])
    const thin = thinPath(many, 200)
    expect(thin).toHaveLength(200)
    expect(thin[0]).toEqual([127, 37])
    expect(thin.at(-1)).toEqual([127.0999, 37])
  })
})

describe('경기도 응답 해석', () => {
  it('도착정보: 노선명은 항상 문자열, 빈 예측값은 null (새벽 응답)', () => {
    const arrivals = parseArrivals(listFrom(arrivalFixture))
    expect(arrivals.length).toBeGreaterThan(10)
    expect(arrivals.every((a) => typeof a.routeName === 'string')).toBe(true)
    expect(arrivals.find((a) => a.routeName === '81')).toBeDefined()
    expect(arrivals.every((a) => a.predictSec === null)).toBe(true)
  })
  it('정류소: mobileNo 앞 공백 제거', () => {
    const stations = parseStations(listFrom(aroundFixture))
    expect(stations.length).toBeGreaterThan(5)
    expect(stations.every((s) => s.mobileNo === null || s.mobileNo === s.mobileNo.trim())).toBe(true)
  })
  it('정류소 매칭: 길 양쪽 같은 이름 중 가까운 쪽 (S2 정답 202000005)', () => {
    const stations = parseStations(listFrom(aroundFixture))
    const leg = parseTransit(transitFixture).busLegs[0]
    expect(matchStation(leg.boardName, leg.boardPoint, stations)?.stationId).toBe('202000005')
  })
  it('이름이 맞아도 너무 멀면 매칭하지 않음', () => {
    const stations = parseStations(listFrom(aroundFixture))
    expect(matchStation('아주대.아주대학교병원', [127.06, 37.3], stations)).toBeNull()
  })
})

describe('탈 수 있는지 판단', () => {
  it('8분 후 버스, 1.2km, 횡단보도 2개, 평소 5\'45" → 못 탐', () => {
    const j = judge({ secondsUntilBus: 480, distanceM: 1200, judgePaceSec: 345, crosswalkCount: 2 })
    expect(j.conservativeWaitSec).toBe(132)
    expect(j.expectedWaitSec).toBe(88)
    expect(j.requiredPaceSec).toBe(240) // (480 - 60 - 132) / 1.2
    expect(j.reachable).toBe(false)
  })
  it('15분 후 버스면 탈 수 있음, 여유 계산', () => {
    const j = judge({ secondsUntilBus: 900, distanceM: 1200, judgePaceSec: 345, crosswalkCount: 2 })
    expect(j.requiredPaceSec).toBe(590)
    expect(j.predictedRunSec).toBe(414)
    expect(j.marginSec).toBe(294)
    expect(j.reachable).toBe(true)
  })
  it('남은 시간이 0 이하면 필요 페이스 없음', () => {
    const j = judge({ secondsUntilBus: 100, distanceM: 300, judgePaceSec: 345, crosswalkCount: 1 })
    expect(j.requiredPaceSec).toBeNull()
    expect(j.reachable).toBe(false)
  })
  it('필요 페이스 = 판단 페이스면 탈 수 있음(경계)', () => {
    const j = judge({ secondsUntilBus: 405, distanceM: 1000, judgePaceSec: 345, crosswalkCount: 0 })
    expect(j.requiredPaceSec).toBe(345)
    expect(j.reachable).toBe(true)
  })
})

describe('1.5km 후보 고르기', () => {
  const st = (seq: number, x: number): RouteStation => ({ stationId: `s${seq}`, name: `정류장${seq}`, mobileNo: null, region: null, point: [x, 37.28], seq })
  // 경도 0.01도 ≈ 885m (위도 37.28)
  const stations = [st(1, 127.0), st(2, 127.01), st(3, 127.02), st(4, 127.03), st(5, 127.04), st(6, 127.05)]
  const origin: [number, number] = [127.02, 37.28]

  it('탑승 정류장 → 앞쪽(먼 순번부터) → 뒤쪽(가까운 순), 내릴 정류장 앞까지, 1.5km 안', () => {
    const c = pickCandidates(stations, origin, 3, 6)
    expect(c.map((s) => s.stationId)).toEqual(['s3', 's4', 's2'])
  })
  it('개수 제한', () => {
    expect(pickCandidates(stations, origin, 3, 6, 5000, 2)).toHaveLength(2)
  })
  it('내릴 정류장과 그 뒤는 제외', () => {
    const c = pickCandidates(stations, origin, 3, 4, 5000)
    expect(c.every((s) => s.seq < 4)).toBe(true)
  })
})

describe('추천 고르기', () => {
  it('탑승 후 남은 비율: 앞쪽 정류장일수록 줄어듦', () => {
    expect(rideFraction(20, 20, 33)).toBe(1)
    expect(rideFraction(20, 26, 33)).toBeCloseTo(7 / 13)
    expect(rideFraction(20, 15, 33)).toBeCloseTo(18 / 13)
    expect(rideFraction(5, 5, 5)).toBe(1)
  })
  const base = 1_000_000
  it('탈 수 있고 기존보다 빠른 후보 중 가장 빨리 도착하는 것', () => {
    const r = chooseBest(
      [
        { id: 'a', reachable: true, marginSec: 10, recommendedArrivalMs: base - 100 },
        { id: 'b', reachable: true, marginSec: 200, recommendedArrivalMs: base - 500 },
        { id: 'c', reachable: false, marginSec: -5, recommendedArrivalMs: base - 900 },
      ],
      base,
    )
    expect(r).toEqual({ best: expect.objectContaining({ id: 'b' }), recommended: true })
  })
  it('기존 경로보다 늦으면 추천하지 않고, 가장 아까운 후보를 돌려줌', () => {
    const r = chooseBest(
      [
        { id: 'a', reachable: true, marginSec: 30, recommendedArrivalMs: base + 100 },
        { id: 'b', reachable: false, marginSec: -20, recommendedArrivalMs: base - 100 },
      ],
      base,
    )
    expect(r).toEqual({ best: expect.objectContaining({ id: 'a' }), recommended: false })
  })
  it('후보가 없으면 null', () => {
    expect(chooseBest([], base)).toBeNull()
  })
})
