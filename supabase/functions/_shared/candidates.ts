import { CANDIDATE_RADIUS_M, MAX_CANDIDATES } from './config.ts'
import { distanceM } from './geo.ts'
import type { RouteStation } from './gyeonggi.ts'

type Point = [number, number]

/**
 * 같은 노선에서 출발지 1.5km 안, 내릴 정류장보다 앞에 있는 정류장들.
 * 버스 진행 방향 앞쪽(탑승 정류장보다 뒤 순번)일수록 버스가 늦게 와서 뛸 여유가 생기므로 먼저 고른다.
 * shortcut: 순환·왕복 노선의 회차(turnSeq) 앞뒤를 구분하지 않고 stationSeq 순서만 본다. 회차 지점을 넘는 구간이 문제가 되면 turnSeq로 나눈다.
 */
export function pickCandidates(
  stations: RouteStation[],
  origin: Point,
  boardSeq: number,
  alightSeq: number,
  radiusM = CANDIDATE_RADIUS_M,
  max = MAX_CANDIDATES,
): (RouteStation & { straightM: number })[] {
  const inRange = stations
    .filter((s) => s.seq < alightSeq)
    .map((s) => ({ ...s, straightM: Math.round(distanceM(origin, s.point)) }))
    .filter((s) => s.straightM <= radiusM)
  const board = inRange.filter((s) => s.seq === boardSeq)
  const ahead = inRange.filter((s) => s.seq > boardSeq).sort((a, b) => b.seq - a.seq)
  const behind = inRange.filter((s) => s.seq < boardSeq).sort((a, b) => a.straightM - b.straightM)
  return [...board, ...ahead, ...behind].slice(0, max)
}

/**
 * 후보 정류장에서 목적지까지 남은 시간 비율. 탑승 정류장 기준 소요(카카오)를 정류장 수로 나눠 쓴다.
 * shortcut: 정류장 간격이 같다고 보는 선형 추정. 경로 형상 API로 거리 비율을 쓰면 더 정확하다.
 */
export function rideFraction(boardSeq: number, candidateSeq: number, alightSeq: number): number {
  const total = alightSeq - boardSeq
  if (total <= 0) return 1
  return Math.min(Math.max((alightSeq - candidateSeq) / total, 0), 2)
}

export interface Evaluated {
  reachable: boolean
  marginSec: number
  recommendedArrivalMs: number
}

/**
 * 뛰어서 탈 수 있고 기존 경로보다 빨리 도착하는 후보 중 가장 빨리 도착하는 것.
 * 그런 후보가 없으면 가장 아깝게 놓친 후보(여유가 가장 큰 것)를 "추천 없음"으로 돌려준다.
 */
export function chooseBest<T extends Evaluated>(items: T[], baselineArrivalMs: number | null): { best: T; recommended: boolean } | null {
  if (items.length === 0) return null
  const wins = items
    .filter((i) => i.reachable && (baselineArrivalMs === null || i.recommendedArrivalMs < baselineArrivalMs))
    .sort((a, b) => a.recommendedArrivalMs - b.recommendedArrivalMs)
  if (wins.length) return { best: wins[0], recommended: true }
  return { best: [...items].sort((a, b) => b.marginSec - a.marginSec)[0], recommended: false }
}
