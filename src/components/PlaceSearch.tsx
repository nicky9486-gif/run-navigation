import { useEffect, useId, useState } from 'react'
import { searchPlaces, type Place } from '../lib/kakaoMaps'
import styles from '../styles/Transit.module.css'

interface Props {
  label: string
  value: Place | null
  onChange: (place: Place | null) => void
  near?: { lat: number; lng: number }
  placeholder?: string
  autoFocus?: boolean
}

type Results = { query: string; places: Place[] } | { query: string; error: string }

export function PlaceSearch({ label, value, onChange, near, placeholder, autoFocus }: Props) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Results | null>(null)
  const trimmed = query.trim()

  useEffect(() => {
    if (value || trimmed.length < 2) return
    let active = true
    // 타이핑이 멈춘 뒤에만 검색한다
    const timer = window.setTimeout(() => {
      searchPlaces(trimmed, near)
        .then((places) => active && setResults({ query: trimmed, places }))
        .catch((e: Error) => active && setResults({ query: trimmed, error: e.message }))
    }, 300)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [trimmed, value, near])

  if (value) {
    return (
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{label}</span>
        <div className={styles.chosen}>
          <span>
            <strong>{value.name}</strong>
            <span className={styles.muted}> {value.address}</span>
          </span>
          <button type="button" className={styles.linkButton} onClick={() => onChange(null)}>
            바꾸기
          </button>
        </div>
      </div>
    )
  }

  const current = results && results.query === trimmed ? results : null
  const searching = trimmed.length >= 2 && !current
  return (
    <div className={styles.field}>
      <label className={styles.fieldLabel} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={styles.input}
        type="search"
        value={query}
        placeholder={placeholder}
        autoComplete="off"
        // eslint-disable-next-line jsx-a11y/no-autofocus -- 위치를 못 얻었을 때만 출발지 입력으로 바로 옮긴다
        autoFocus={autoFocus}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div aria-live="polite">
        {searching && <p className={styles.muted}>검색 중…</p>}
        {current && 'error' in current && <p className={styles.errorText}>{current.error}</p>}
        {current && 'places' in current && current.places.length === 0 && <p className={styles.muted}>검색 결과가 없어요.</p>}
        {current && 'places' in current && current.places.length > 0 && (
          <ul className={styles.results}>
            {current.places.map((p) => (
              <li key={p.id}>
                <button type="button" className={styles.result} onClick={() => onChange(p)}>
                  <strong>{p.name}</strong>
                  <span className={styles.muted}>{p.address}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
