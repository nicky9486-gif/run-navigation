import { useCallback, useEffect, useState } from 'react'
import { authErrorMessage } from '../auth/errors'
import { loadPaceData, type PaceData } from './paceApi'

export type PaceDataState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: PaceData }
  | { status: 'error'; message: string }

interface Result {
  key: string
  data?: PaceData
  message?: string
}

export function usePaceData(userId: string | null) {
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const key = userId ? `${userId}:${version}` : null

  useEffect(() => {
    if (!userId) return
    let active = true
    const requestKey = `${userId}:${version}`
    loadPaceData(userId)
      .then((data) => active && setResult({ key: requestKey, data }))
      .catch((e) => active && setResult({ key: requestKey, message: authErrorMessage(e) }))
    return () => {
      active = false
    }
  }, [userId, version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])

  // 지금 요청의 결과가 아직 없으면 로딩 중이다 (effect 안에서 로딩 상태를 따로 set하지 않는다)
  let state: PaceDataState
  if (!key) state = { status: 'idle' }
  else if (result?.key !== key) state = { status: 'loading' }
  else if (result.data) state = { status: 'ready', data: result.data }
  else state = { status: 'error', message: result.message ?? '' }

  return { state, reload }
}
