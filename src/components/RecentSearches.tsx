import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import type { Place } from '../lib/kakaoMaps'
import { supabase } from '../lib/supabase'
import styles from '../styles/Transit.module.css'

interface Recent {
  /** 같은 목적지로 여러 번 검색했으면 그 검색 id들 (숨길 때 모두 숨긴다) */
  ids: string[]
  place: Place
}

type State = { key: string; items?: Recent[]; failed?: boolean }

const SHOW = 5

export function RecentSearches({ onPick, disabled }: { onPick: (place: Place) => void; disabled: boolean }) {
  const { status, user } = useAuth()
  const [state, setState] = useState<State | null>(null)
  const [version, setVersion] = useState(0)
  const [hiding, setHiding] = useState<string | null>(null)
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
  return (
    <section aria-labelledby="recent-title">
      <h2 id="recent-title" className={styles.recentTitle}>
        최근 검색
      </h2>
      {!current && <div className={styles.recentSkeleton} aria-busy="true" aria-label="최근 검색 불러오는 중" />}
      {current?.failed && (
        <p className={styles.muted}>
          최근 검색을 불러오지 못했어요.{' '}
          <button type="button" className={styles.linkButton} onClick={() => setVersion((v) => v + 1)}>
            다시 시도
          </button>
        </p>
      )}
      {current?.items && current.items.length === 0 && <p className={styles.muted}>아직 검색 기록이 없어요.</p>}
      {current?.items && current.items.length > 0 && (
        <ul className={styles.recentList}>
          {current.items.slice(0, SHOW).map((item) => (
            <li key={item.place.name} className={styles.recentItem}>
              <button type="button" className={styles.recentPick} disabled={disabled} onClick={() => onPick(item.place)}>
                {item.place.name}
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
