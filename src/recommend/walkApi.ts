import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { RecommendError } from './api'

export interface WalkResult {
  searchId: string
  distanceM: number
  timeSec: number
  crosswalkCount: number
  path: [number, number][]
}

interface WalkInput {
  clientRequestId: string
  origin: { lat: number; lng: number }
  dest: { lat: number; lng: number; name: string; placeId?: string }
  mode?: 'run_eta' | 'target_time'
  targetArrivalAt?: string
}

async function invoke(input: WalkInput): Promise<WalkResult> {
  const { data, error } = await supabase.functions.invoke<WalkResult>('walk', { body: input })
  if (error) {
    const code =
      error instanceof FunctionsHttpError
        ? await error.context
            .json()
            .then((b: { error?: string }) => b.error ?? 'unknown')
            .catch(() => 'unknown')
        : 'network_error'
    throw new RecommendError(code)
  }
  if (!data) throw new RecommendError('unknown')
  return data
}

// 도보 탭과 러닝 탭이 같은 결과를 쓰도록 요청 키별로 기억한다 (탭을 바꿔도 다시 부르지 않는다)
const cache = new Map<string, Promise<WalkResult>>()

export function requestWalk(input: WalkInput): Promise<WalkResult> {
  const hit = cache.get(input.clientRequestId)
  if (hit) return hit
  const promise = invoke(input)
  cache.set(input.clientRequestId, promise)
  promise.catch(() => cache.delete(input.clientRequestId))
  return promise
}

/** 목표 시간 역계산을 [계산]할 때 한 번 기록한다 (KPI: 기능별 사용) */
export function logTargetTime(input: Omit<WalkInput, 'mode' | 'clientRequestId'> & { targetArrivalAt: string }): Promise<WalkResult> {
  return invoke({ ...input, clientRequestId: crypto.randomUUID(), mode: 'target_time' })
}
