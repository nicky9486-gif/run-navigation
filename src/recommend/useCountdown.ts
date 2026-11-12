import { useEffect, useState } from 'react'
import { secondsUntil } from '../lib/format'

/** targetIso까지 남은 초를 1초마다 갱신한다 */
export function useCountdown(targetIso: string | null | undefined): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!targetIso) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [targetIso])
  return targetIso ? secondsUntil(targetIso, now) : null
}
