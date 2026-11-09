import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import styles from '../styles/Home.module.css'

export function Home() {
  const auth = useAuth()

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.brand}>Run-Navigation</h1>
        {auth.status === 'loading' ? (
          <span className={styles.accountSkeleton} aria-hidden="true" />
        ) : auth.isAnonymous ? (
          <Link to="/login" className={styles.account}>
            로그인
          </Link>
        ) : (
          <Link to="/me" className={styles.account}>
            {auth.nickname ? `${auth.nickname} 님` : '내 정보'}
          </Link>
        )}
      </header>
      <main className={styles.main}>
        <section aria-labelledby="search-title">
          <h2 id="search-title" className="visually-hidden">
            길찾기
          </h2>
          <p className={styles.placeholder}>길찾기와 러닝 환승 추천은 다음 단계에서 만들어요.</p>
        </section>
      </main>
      <footer className={styles.footer}>로그인 없이도 길찾기와 추천을 쓸 수 있어요 (기본 페이스 적용)</footer>
    </div>
  )
}
