import { paceFromDistanceTime, parseDistance, splitSeconds, timeFromDistancePace, toSeconds } from './pace'

/** 계산기 입력칸 값(문자열 그대로) */
export interface CalcFields {
  distance: string
  timeMin: string
  timeSec: string
  paceMin: string
  paceSec: string
}

export type Changed = 'distance' | 'time' | 'pace'

export function emptyFields(distance: string): CalcFields {
  return { distance, timeMin: '', timeSec: '', paceMin: '', paceSec: '' }
}

function setTime(fields: CalcFields, sec: number): CalcFields {
  const t = splitSeconds(sec)
  return { ...fields, timeMin: t.min, timeSec: t.sec }
}

function setPace(fields: CalcFields, sec: number): CalcFields {
  const p = splitSeconds(sec)
  return { ...fields, paceMin: p.min, paceSec: p.sec }
}

/** 페이스를 정하고, 거리가 있으면 시간을 다시 계산한다 */
export function withPace(fields: CalcFields, paceSec: number): CalcFields {
  const next = setPace(fields, paceSec)
  const distance = parseDistance(fields.distance)
  const time = distance ? timeFromDistancePace(distance, paceSec) : null
  return time ? setTime(next, time) : next
}

/** 거리·시간이 바뀌면 페이스를, 페이스가 바뀌면 시간을 다시 계산한다 (가민 페이스 계산기 방식) */
export function recompute(next: CalcFields, changed: Changed): CalcFields {
  const distance = parseDistance(next.distance)
  if (!distance) return next
  const time = toSeconds(next.timeMin, next.timeSec)
  const pace = toSeconds(next.paceMin, next.paceSec)
  if (changed === 'pace') {
    const t = pace ? timeFromDistancePace(distance, pace) : null
    return t ? setTime(next, t) : next
  }
  if (time) {
    const p = paceFromDistanceTime(distance, time)
    return p ? setPace(next, p) : next
  }
  // 시간이 비어 있고 거리만 바뀌었으면 페이스를 기준으로 시간을 채운다
  return changed === 'distance' && pace ? withPace(next, pace) : next
}

export function paceSecondsOf(fields: CalcFields): number | null {
  return toSeconds(fields.paceMin, fields.paceSec)
}
