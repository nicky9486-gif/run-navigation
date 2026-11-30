import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { requestPasswordReset } from '../auth/authActions'
import { authErrorMessage } from '../auth/errors'
import { BackHeader } from '../components/BackHeader'
import styles from '../styles/Auth.module.css'

/** 비밀번호 찾기: 이메일로 재설정 링크 보내기 */
export function ForgotPassword() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const email = String(new FormData(event.currentTarget).get('email')).trim()
    setPending(true)
    setError(null)
    try {
      await requestPasswordReset(email)
      setSentTo(email)
    } catch (e) {
      setError(authErrorMessage(e))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className={styles.page}>
      <BackHeader to="/login" />
      <main className={styles.main}>
        <h1 className={styles.title}>비밀번호 찾기</h1>
        {sentTo ? (
          <section className={styles.card} aria-labelledby="sent-title" role="status">
            <h2 id="sent-title" className={styles.cardTitle}>
              메일을 확인해 주세요
            </h2>
            <p className={styles.cardText}>
              {sentTo}로 가입된 계정이 있으면 비밀번호 재설정 링크를 보냈어요. 메일이 안 보이면 스팸함도 확인해 주세요.
            </p>
            <div className={styles.links}>
              <Link to="/login">로그인으로</Link>
            </div>
          </section>
        ) : (
          <form className={styles.form} onSubmit={onSubmit}>
            <p className={styles.cardText}>가입한 이메일을 입력하면 새 비밀번호를 정할 수 있는 링크를 보내 드려요. 카카오·구글로 가입했다면 그 버튼으로 로그인해 주세요.</p>
            <label className={styles.field}>
              이메일
              <input className={styles.input} name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
            </label>
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            <button type="submit" className={styles.primary} disabled={pending}>
              {pending ? '보내는 중…' : '재설정 링크 보내기'}
            </button>
          </form>
        )}
      </main>
    </div>
  )
}
