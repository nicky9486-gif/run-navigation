import { CROSSWALK_CONSERVATIVE_SEC, CROSSWALK_MEAN_SEC, SAFETY_BUFFER_SEC } from './config.ts'

export interface JudgeInput {
  /** 버스가 정류장에 도착할 때까지 남은 초 */
  secondsUntilBus: number
  distanceM: number
  /** 판단에 쓸 페이스(초/km). 평소 또는 전력 */
  judgePaceSec: number
  crosswalkCount: number
}

export interface Judgement {
  predictedRunSec: number
  expectedWaitSec: number
  conservativeWaitSec: number
  /** null = 남은 시간이 0 이하라 어떤 페이스로도 못 탄다 */
  requiredPaceSec: number | null
  /** 판단 페이스로 뛰었을 때 남는 시간(초). 음수면 못 탄다 */
  marginSec: number
  reachable: boolean
}

/**
 * 버스 도착 1분 전 정류장 도착 + 횡단보도 보수 대기(개당 66초)를 빼고 남은 시간 안에 뛸 수 있는지.
 * 필요 페이스가 판단 페이스보다 느리면(숫자가 크면) 탈 수 있다.
 */
export function judge({ secondsUntilBus, distanceM, judgePaceSec, crosswalkCount }: JudgeInput): Judgement {
  const km = Math.max(distanceM, 1) / 1000
  const expectedWaitSec = crosswalkCount * CROSSWALK_MEAN_SEC
  const conservativeWaitSec = crosswalkCount * CROSSWALK_CONSERVATIVE_SEC
  const availableSec = secondsUntilBus - SAFETY_BUFFER_SEC - conservativeWaitSec
  const predictedRunSec = Math.round(km * judgePaceSec)
  const requiredPaceSec = availableSec > 0 ? Math.floor(availableSec / km) : null
  return {
    predictedRunSec,
    expectedWaitSec,
    conservativeWaitSec,
    requiredPaceSec,
    marginSec: Math.round(availableSec - predictedRunSec),
    reachable: requiredPaceSec !== null && requiredPaceSec >= judgePaceSec,
  }
}
