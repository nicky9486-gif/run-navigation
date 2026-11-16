import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import type { Place } from '../lib/kakaoMaps'
import { supabase } from '../lib/supabase'
import styles from '../styles/Home.module.css'

interface Recent {
  /** 같은 목적지로 여러 번 검색했으면 그 검색 id들 (숨길 때 모두 숨긴다) */
  ids: string[]
  place: Place
}

type State = { key: string; items?: Recent[]; failed?: boolean }

const SHOW = 5
// 스켈레톤은 이 시간까지만 보이고, 그 뒤에도 못 불러왔으면 기록 없음 안내로 바꾼다
const SKELETON_MAX_MS = 2000
const EMPTY_TEXT = '뛰면 저 버스를 탈 수 있을지 알려드려요'

export function RecentSearches({ onPick, disabled }: { onPick: (place: Place) => void; disabled: boolean }) {
  const { status, user } = useAuth()
  const [state, setState] = useState<State | null>(null)
  const [version, setVersion] = useState(0)
  const [hiding, setHiding] = useState<string | null>(null)
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SKELETON_MAX_MS)
    return () => window.clearTimeout(timer)
  }, [])
  const key = status === 'ready' && user ? `${user.id}:${version}` : null

  useEffect(() => {
    if (!key) return
    let active = true
    // RLS: 본인 검색 중 숨기지 않은 것만 보인다
    supabase
      .from('searches')
      .select('id, dest_name, dest_lat, dest_lng, dest_place_id')
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        if (!active) return
        if (error) return setState({ key, failed: true })
        const byName = new Map<string, Recent>()
        for (const s of data ?? []) {
          const existing = byName.get(s.dest_name)
          if (existing) existing.ids.push(s.id)
          else byName.set(s.dest_name, { ids: [s.id], place: { id: s.dest_place_id ?? s.id, name: s.dest_name, address: '', lat: s.dest_lat, lng: s.dest_lng } })
        }
        setState({ key, items: [...byName.values()] })
      })
    return () => {
      active = false
    }
  }, [key])

  async function hide(item: Recent) {
    if (hiding) return
    setHiding(item.place.name)
    // hide_search는 멱등이라 이미 숨긴 것을 다시 보내도 괜찮다
    const results = await Promise.all(item.ids.map((id) => supabase.rpc('hide_search', { p_search_id: id })))
    setHiding(null)
    if (results.some((r) => r.error)) return setState((s) => (s ? { ...s, failed: true } : s))
    setVersion((v) => v + 1)
  }

  const current = state?.key === key ? state : null
  // 불러오기 실패(지우기 실패 포함)는 섹션을 통째로 숨긴다
  if (current?.failed) return null
  const items = current?.items ?? []
  return (
    <section className={styles.recent} aria-labelledby="recent-title">
      <h2 id="recent-title" className={styles.sectionTitle}>
        최근 검색
      </h2>
      {!current && !slow && <div className={styles.recentSkeleton} aria-busy="true" aria-label="최근 검색 불러오는 중" />}
      {/* 익명 사용자도 기록이 있으면 목록을 보여주고, 기록이 없거나 접속이 안 되면 안내 한 줄 */}
      {(current || slow) && items.length === 0 && <p className={styles.recentEmpty}>{EMPTY_TEXT}</p>}
      {items.length > 0 && (
        <ul className={styles.recentList}>
          {items.slice(0, SHOW).map((item) => (
            <li key={item.place.name} className={styles.recentItem}>
              <button type="button" className={styles.recentPick} disabled={disabled} onClick={() => onPick(item.place)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                <span className={styles.recentName}>{item.place.name}</span>
              </button>
              <button
                type="button"
                className={styles.recentHide}
                aria-label={`${item.place.name} 최근 검색에서 지우기`}
                disabled={hiding !== null}
                onClick={() => void hide(item)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
