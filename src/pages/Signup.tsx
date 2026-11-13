import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { signUpWithEmail } from '../auth/authActions'
import { authErrorMessage } from '../auth/errors'
import { BackHeader } from '../components/BackHeader'
import { SocialButtons } from '../components/SocialButtons'
import styles from '../styles/Auth.module.css'

const MIN_PASSWORD = 8

export function Signup() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (auth.status === 'ready' && !auth.isAnonymous) return <Navigate to="/me" replace />

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const nickname = String(form.get('nickname')).trim()
    const email = String(form.get('email')).trim()
    const password = String(form.get('password'))
    if (!nickname) return setError('닉네임을 입력해 주세요.')
    if (password.length < MIN_PASSWORD) return setError(`비밀번호는 ${MIN_PASSWORD}자 이상이어야 해요.`)

    setPending(true)
    setError(null)
    auth.clearError()
    try {
      await signUpWithEmail(nickname, email, password)
      navigate('/me', { replace: true })
    } catch (e) {
      setError(authErrorMessage(e))
      setPending(false)
    }
  }

  const message = error ?? auth.error
  // 익명 접속이 실패해도(예: 자동 가입 방지 확인 실패) 카카오·구글·이메일로는 로그인할 수 있게 둔다
  const notReady = auth.status === 'loading'

  return (
    <div className={styles.page}>
      <BackHeader to="/login" />
      <main className={styles.main}>
        <div className={styles.intro}>
          <h1 className={styles.title}>Run-Navigation 가입하기</h1>
          <p className={styles.sub}>
            이미 계정이 있나요? <Link to="/login">로그인</Link>
          </p>
        </div>

        {message && (
          <p role="alert" className={styles.error}>
            {message}
          </p>
        )}

        <SocialButtons verb="가입" disabled={notReady || pending} onError={setError} />

        <div className={styles.divider} role="separator">
          또는 이메일로
        </div>

        <form className={styles.form} onSubmit={onSubmit}>
          <label className={styles.field}>
            닉네임
            <input className={styles.input} name="nickname" autoComplete="nickname" required maxLength={20} />
          </label>
          <label className={styles.field}>
            이메일
            <input className={styles.input} name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
          </label>
          <label className={styles.field}>
            비밀번호 ({MIN_PASSWORD}자 이상)
            <input className={styles.input} name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} />
          </label>
          <label className={styles.check}>
            <input name="agree" type="checkbox" required />
            이용약관과 개인정보처리방침에 동의해요 (필수)
          </label>
          <button type="submit" className={styles.primary} disabled={notReady || pending}>
            {pending ? '가입 처리 중…' : '가입하기'}
          </button>
        </form>

        <p className={styles.note}>가입하면 지금까지의 추천·탑승 기록이 새 계정으로 그대로 이어져요.</p>
      </main>
    </div>
  )
}
