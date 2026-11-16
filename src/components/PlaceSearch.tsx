import { useEffect, useState } from 'react'
import { searchPlaces, type Place } from '../lib/kakaoMaps'
import styles from '../styles/Home.module.css'

interface Props {
  /** 화면에는 보이지 않고 스크린리더가 읽는 이름 (출발·도착) */
  label: string
  /** 줄 왼쪽 표시: 출발은 파란 테두리 원, 도착은 검정 원 */
  dot: 'origin' | 'dest'
  value: Place | null
  onChange: (place: Place | null) => void
  near?: { lat: number; lng: number }
  placeholder?: string
  autoFocus?: boolean
}

type Results = { query: string; places: Place[] } | { query: string; error: string }

/** 출발/도착 상자의 한 줄(48px). 고른 뒤에도 높이는 같고, 검색 결과는 상자 아래로 겹쳐 펼친다 */
export function PlaceSearch({ label, dot, value, onChange, near, placeholder, autoFocus }: Props) {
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

  const mark = <span className={dot === 'origin' ? styles.dotOrigin : styles.dotDest} aria-hidden="true" />

  if (value) {
    return (
      <div className={styles.row} role="group" aria-label={label}>
        {mark}
        <span className={styles.rowText}>
          <span className={styles.placeName}>{value.name}</span>
          {value.address && <span className={styles.placeAddress}>{value.address}</span>}
        </span>
        <button type="button" className={styles.change} onClick={() => onChange(null)}>
          변경
        </button>
      </div>
    )
  }

  const current = results && results.query === trimmed ? results : null
  const searching = trimmed.length >= 2 && !current
  const open = searching || current !== null
  return (
    <div className={styles.row}>
      {mark}
      <input
        className={styles.rowInput}
        type="search"
        aria-label={label}
        value={query}
        placeholder={placeholder}
        autoComplete="off"
        // eslint-disable-next-line jsx-a11y/no-autofocus -- 위치를 못 얻었을 때만 출발지 입력으로 바로 옮긴다
        autoFocus={autoFocus}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className={open ? styles.dropdown : undefined} aria-live="polite">
        {searching && <p className={styles.dropdownNote}>검색 중…</p>}
        {current && 'error' in current && <p className={styles.dropdownError}>{current.error}</p>}
        {current && 'places' in current && current.places.length === 0 && <p className={styles.dropdownNote}>검색 결과가 없어요.</p>}
        {current && 'places' in current && current.places.length > 0 && (
          <ul className={styles.results}>
            {current.places.map((p) => (
              <li key={p.id}>
                <button type="button" className={styles.result} onClick={() => onChange(p)}>
                  <span className={styles.placeName}>{p.name}</span>
                  <span className={styles.placeAddress}>{p.address}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
