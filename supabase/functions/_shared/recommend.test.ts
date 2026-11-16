import { describe, expect, it } from 'vitest'
import { chooseBest, directAlight, pickCandidates, rideFraction, rideSecAlong } from './candidates.ts'
import jamsilFixture from './fixtures/kakao_transit_ajou_jamsil.json'
import arrivalFixture from './fixtures/gg_arrival_ajou.json'
import aroundFixture from './fixtures/gg_station_around_ajou.json'
import transitFixture from './fixtures/transit_ajou_suwonstn.json'
import walkNone from './fixtures/walk_no_crosswalk.json'
import walkOne from './fixtures/walk_one_crosswalk.json'
import walkTwo from './fixtures/walk_two_crosswalks.json'
import { listFrom, matchStation, parseArrivals, parseStations, type RouteStation } from './gyeonggi.ts'
import { judge } from './judge.ts'
import { compareLive, crosswalksIn, liveEta, parseTransit, parseWalk, thinPath, type LiveRouteOption, type RouteOption } from './kakao.ts'

describe('카카오 대중교통 해석 (아주대 → 수원역, 스파이크 S2 응답)', () => {
  const t = parseTransit(transitFixture)
  it('기존 경로는 가장 빠른 경로의 소요시간', () => {
    expect(t.baselineSec).toBe(1930)
  })
  it('경로의 모든 버스 구간(환승 뒤 포함): 탑승 정류장, 같은 구간 노선들, 탑승 후 소요', () => {
    // (탑승 정류장, 노선 묶음)이 같은 것은 한 번만 → 16개. 첫 버스 정류장 4곳 + 환승해서 타는 정류장 2곳
    expect(t.busLegs).toHaveLength(16)
    expect(new Set(t.busLegs.map((l) => l.boardName))).toEqual(
      new Set([
        '아주대.아주대학교병원',
        '우만동선경아파트',
        '창현고교.아주대학교.유신고교',
        '아주대삼거리',
        '아주대시외버스/아주대입구.우리은행',
        '가족여성회관.이춘택병원.해움미술관.수원농협',
      ]),
    )
    expect(t.busLegs[0].boardName).toBe('아주대.아주대학교병원')
    expect(t.busLegs[0].routeNames).toEqual(expect.arrayContaining(['13-4', '720-2', '11-1', '32-4']))
    expect(t.busLegs[1].routeNames).toEqual(expect.arrayContaining(['202', '4500']))
    expect(t.busLegs[0].afterBoardingSec).toBeGreaterThan(0)
  })
  it('응답이 비면 빈 결과', () => {
    expect(parseTransit({ status: 'NO_RESULTS' })).toEqual({ baselineSec: null, busLegs: [], options: [] })
  })
})

describe('환승 뒤 빨간 버스와 경로 목록 (아주대삼거리 → 와드 잠실점, 2026-11-13 응답)', () => {
  const t = parseTransit(jamsilFixture)
  it('환승해서 타는 빨간 버스 구간도 후보 재료로 나온다', () => {
    const red = t.busLegs.filter((l) => l.routeNames.includes('1112') || l.routeNames.includes('1007'))
    expect(red.map((l) => l.boardName)).toEqual(expect.arrayContaining(['영통입구(시외버스)', '우만동4단지']))
    // 그 버스에 탄 뒤 소요만 센다 (앞의 마을·시내버스 구간 제외)
    expect(red.find((l) => l.boardName === '우만동4단지')!.afterBoardingSec).toBeLessThan(80 * 60)
    // 첫 버스 구간은 갈아탄 뒤 시간까지 afterBoardingSec에 들어가고, rideSec은 그 버스만의 시간이다
    const feeder = t.busLegs.find((l) => l.routeNames.includes('7000'))!
    expect(feeder.rideSec).toBeLessThan(15 * 60)
    expect(feeder.afterBoardingSec - feeder.rideSec).toBeGreaterThan(60 * 60)
  })
  it('경로 목록은 소요시간 순, 버스 종류·요금·구간이 들어 있다', () => {
    expect(t.options).toHaveLength(15)
    expect(t.options.map((o) => o.totalSec)).toEqual([...t.options.map((o) => o.totalSec)].sort((a, b) => a - b))
    expect(t.baselineSec).toBe(t.options[0].totalSec)
    const first = t.options[0]
    // 시외버스가 낀 경로는 요금이 없이 온다 → 화면에서 생략
    expect(t.options.some((o) => (o.fare ?? 0) > 0)).toBe(true)
    expect(first.legs.filter((l) => l.type === 'BUS').map((l) => l.names)).toContainEqual(['1112'])
    expect(first.legs.find((l) => l.names.includes('1112'))!.busType).toBe('직행')
  })
})

describe('직행 노선 확인과 버스 소요 추정', () => {
  // 직선 위 정류장: 0.01도 간격(약 1.1km)
  const line: RouteStation[] = [1, 2, 3, 4, 5].map((seq) => ({ stationId: `s${seq}`, name: `정류장${seq}`, mobileNo: '', region: '', point: [127 + seq * 0.01, 37.3] as [number, number], seq }))
  it('탑승 정류장 뒤에서 목적지 500m 안 정류장을 직행 하차로 고른다', () => {
    expect(directAlight(line, [127.05, 37.302], 2)?.seq).toBe(5)
    expect(directAlight(line, [127.05, 37.302], 5)).toBeNull() // 뒤쪽 정류장은 안 된다
    expect(directAlight(line, [127.2, 37.3], 2)).toBeNull() // 목적지 근처를 안 지나면 직행 아님
  })
  it('정류장 좌표를 이은 거리를 평균 시속 25km로 나눈다', () => {
    const sec = rideSecAlong(line, 2, 5) // 경도 0.03도 ≈ 2.65km → 약 382초
    expect(sec).toBeGreaterThan(370)
    expect(sec).toBeLessThan(395)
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

describe('범위 안 후보 고르기', () => {
  const st = (seq: number, x: number): RouteStation => ({ stationId: `s${seq}`, name: `정류장${seq}`, mobileNo: null, region: null, point: [x, 37.28], seq })
  // 경도 0.01도 ≈ 885m (위도 37.28)
  const stations = [st(1, 127.0), st(2, 127.01), st(3, 127.02), st(4, 127.03), st(5, 127.04), st(6, 127.05)]
  const origin: [number, number] = [127.02, 37.28]

  it('탑승 정류장 → 앞쪽(먼 순번부터) → 뒤쪽(가까운 순), 내릴 정류장 앞까지, 반경 안', () => {
    const c = pickCandidates(stations, origin, 3, 6, 1500)
    expect(c.map((s) => s.stationId)).toEqual(['s3', 's4', 's2'])
  })
  it('기본 반경 2.5km면 1.8km 떨어진 정류장도 들어간다', () => {
    const c = pickCandidates(stations, origin, 3, 6)
    expect(c.map((s) => s.stationId)).toEqual(['s3', 's5', 's4', 's2', 's1'])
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

describe('실시간 도착으로 경로 순서 정하기', () => {
  const bus = (names: string[], sec: number): RouteOption['legs'][number] => ({ type: 'BUS', names, busType: '일반', from: 'A', to: 'B', sec, stopCount: 5, path: [] })
  const fastButLate: RouteOption = { totalSec: 40 * 60, fare: null, transfers: 0, walkSec: 0, legs: [bus(['1112'], 40 * 60)] }
  const slowButNow: RouteOption = { totalSec: 50 * 60, fare: null, transfers: 0, walkSec: 0, legs: [bus(['8200'], 50 * 60)] }

  it('46분 뒤 버스는 기다리는 시간까지 더해서 1분 뒤 버스 경로보다 늦다', () => {
    const late = liveEta(fastButLate, 60, [{ routeName: '1112', sec: 46 * 60 }])
    const now = liveEta(slowButNow, 60, [{ routeName: '8200', sec: 90 }])
    expect(late.etaSec).toBe(86 * 60)
    expect(now.etaSec).toBe(90 + 50 * 60)
    expect(now.etaSec).toBeLessThan(late.etaSec)
    expect(now).toMatchObject({ waitSec: 90, liveBus: '8200' })
  })
  it('정류장까지 가는 동안 지나가는 버스는 못 타니 다음 버스를 기다린다', () => {
    const r = liveEta(slowButNow, 300, [{ routeName: '8200', sec: 60 }, { routeName: '8200', sec: 900 }])
    expect(r.waitSec).toBe(900)
  })
  it('실시간 정보가 없으면 이동 시간만 (시간표 기준)', () => {
    expect(liveEta(slowButNow, 120, [])).toMatchObject({ etaSec: 120 + 50 * 60, waitSec: null, liveBus: null })
  })
  it('카카오가 출발 도보를 주면 그 시간을 정류장까지 가는 시간으로 쓴다', () => {
    const walkFirst: RouteOption = { ...slowButNow, totalSec: 55 * 60, legs: [{ ...bus([], 5 * 60), type: 'WALK' }, bus(['8200'], 50 * 60)] }
    expect(liveEta(walkFirst, 9999, [{ routeName: '8200', sec: 10 * 60 }]).etaSec).toBe(60 * 60)
  })
})

describe('경로 목록 순서', () => {
  const leg = (type: 'BUS' | 'SUBWAY'): RouteOption['legs'][number] => ({ type, names: ['x'], busType: null, from: 'A', to: 'B', sec: 600, stopCount: 3, path: [] })
  const opt = (type: 'BUS' | 'SUBWAY', etaSec: number, waitSec: number | null): LiveRouteOption => ({ totalSec: 600, fare: null, transfers: 0, walkSec: 0, legs: [leg(type)], etaSec, waitSec, liveBus: waitSec === null ? null : 'x' })
  it('실시간 정보 없는 버스 경로는 더 빨라 보여도 뒤로, 지하철 시작 경로는 앞쪽 그룹', () => {
    const unknownBus = opt('BUS', 1000, null)
    const liveBus = opt('BUS', 3000, 300)
    const subway = opt('SUBWAY', 2000, null)
    expect([unknownBus, liveBus, subway].sort(compareLive)).toEqual([subway, liveBus, unknownBus])
  })
})
