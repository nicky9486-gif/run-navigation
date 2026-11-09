import { Link } from 'react-router-dom'
import { BackHeader } from '../components/BackHeader'
import styles from '../styles/Auth.module.css'

export function NotFound() {
  return (
    <div className={styles.page}>
      <BackHeader />
      <main className={styles.main}>
        <h1 className={styles.title}>페이지를 찾을 수 없어요</h1>
        <p className={styles.cardText}>
          주소를 확인하거나 <Link to="/">처음 화면</Link>으로 돌아가 주세요.
        </p>
      </main>
    </div>
  )
}
