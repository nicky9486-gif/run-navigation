import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { PasswordChange } from '../components/AccountSettings'
import { BackHeader } from '../components/BackHeader'
import styles from '../styles/Auth.module.css'

/** 비밀번호 재설정 메일 링크로 들어오는 화면. 링크가 그 계정으로 로그인시켜 주므로 새 비밀번호만 정하면 된다 */
export function ResetPassword() {
  const auth = useAuth()

  return (
    <div className={styles.page}>
      <BackHeader to="/login" />
      <main className={styles.main}>
        <h1 className={styles.title}>새 비밀번호 설정</h1>
        {auth.status === 'loading' && <div className={`${styles.skeleton} ${styles.skeletonTall}`} aria-busy="true" aria-label="확인하는 중" />}
        {auth.status !== 'loading' && !auth.isAnonymous && auth.user ? (
          <>
            <PasswordChange />
            <div className={styles.links}>
              <Link to="/me">내 정보로</Link>
            </div>
          </>
        ) : (
          auth.status !== 'loading' && (
            <section className={styles.card} aria-labelledby="reset-invalid">
              <h2 id="reset-invalid" className={styles.cardTitle}>
                링크가 만료됐거나 잘못됐어요
              </h2>
              <p className={styles.cardText}>재설정 링크는 한 번만, 짧은 시간 동안만 쓸 수 있어요. 다시 요청해 주세요.</p>
              <div className={styles.links}>
                <Link to="/forgot">비밀번호 찾기</Link>
              </div>
            </section>
          )
        )}
      </main>
    </div>
  )
}
