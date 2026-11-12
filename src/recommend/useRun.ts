import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { loadRun, type Recommendation, type TripResult } from './api'

export type RunState =
  | { status: 'loading' }
  | { status: 'ready'; recommendation: Recommendation; trip: TripResult | null }
  | { status: 'error' }

interface Result {
  key: string
  value: RunState
}

/** 추천과 탑승 기록을 DB에서 읽는다. 주소의 id만 있으면 새로고침해도 이어진다 */
export function useRun(id: string | undefined) {
  const { status } = useAuth()
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const key = id && status === 'ready' ? `${id}:${version}` : null

  useEffect(() => {
    if (!id || status !== 'ready') return
    let active = true
    const requestKey = `${id}:${version}`
    loadRun(id)
      .then((r) => active && setResult({ key: requestKey, value: { status: 'ready', ...r } }))
      .catch(() => active && setResult({ key: requestKey, value: { status: 'error' } }))
    return () => {
      active = false
    }
  }, [id, status, version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const state: RunState = key && result?.key === key ? result.value : { status: 'loading' }
  return { state, reload }
}
