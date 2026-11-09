import { Link } from 'react-router-dom'
import styles from '../styles/Auth.module.css'

export function BackHeader({ to = '/' }: { to?: string }) {
  return (
    <header className={styles.header}>
      <Link to={to} aria-label="뒤로" className={styles.back}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </Link>
    </header>
  )
}
