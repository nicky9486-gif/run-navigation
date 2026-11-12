import { useState } from 'react'
import { Link } from 'react-router-dom'
import styles from '../styles/Transit.module.css'

export type RouteTab = 'transit' | 'walk' | 'run'

// 기존 지도 앱과 같은 순서. 자차·자전거는 길찾기 API가 아직 없어 안내만 띄운다
const TABS: { id: RouteTab | 'car' | 'bike'; label: string; path?: string }[] = [
  { id: 'car', label: '자차' },
  { id: 'transit', label: '대중교통', path: '/transit' },
  { id: 'walk', label: '도보', path: '/walk' },
  { id: 'bike', label: '자전거' },
  { id: 'run', label: '러닝', path: '/run-eta' },
]

export function RouteTabs({ current, query }: { current: RouteTab; query: string }) {
  const [notice, setNotice] = useState<string | null>(null)
  return (
    <div>
      <nav aria-label="이동수단" className={styles.tabs}>
        {TABS.map((t) =>
          t.path ? (
            <Link key={t.id} to={`${t.path}?${query}`} className={styles.tab} aria-current={t.id === current ? 'page' : undefined} replace>
              {t.label}
            </Link>
          ) : (
            <button key={t.id} type="button" className={styles.tab} onClick={() => setNotice(t.label)}>
              {t.label}
            </button>
          ),
        )}
      </nav>
      <p className={styles.devNotice} role="status">
        {notice && `${notice} 길찾기는 아직 개발 중인 기능이에요. 추후 업데이트될 예정이에요.`}
      </p>
    </div>
  )
}
