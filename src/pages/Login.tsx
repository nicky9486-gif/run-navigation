import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { signInWithEmail } from '../auth/authActions'
import { prefetchCaptcha } from '../auth/captcha'
import { authErrorMessage } from '../auth/errors'
import { BackHeader } from '../components/BackHeader'
import { SocialButtons } from '../components/SocialButtons'
import styles from '../styles/Auth.module.css'

export function Login() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (auth.status === 'ready' && !auth.isAnonymous) return <Navigate to="/me" replace />

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError(null)
    auth.clearError()
    try {
      await signInWithEmail(String(form.get('email')).trim(), String(form.get('password')))
      navigate('/', { replace: true })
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
      <BackHeader />
      <main className={styles.main}>
        <div className={styles.intro}>
          <h1 className={styles.title}>Run-Navigation 로그인</h1>
          <p className={styles.sub}>
            계정이 없나요? <Link to="/signup">회원가입</Link>
          </p>
        </div>

        {message && (
          <p role="alert" className={styles.error}>
            {message}
          </p>
        )}

        <SocialButtons verb="로그인" disabled={notReady || pending} onError={setError} />

        <div className={styles.divider} role="separator">
          또는
        </div>

        {/* 입력칸을 누르는 순간 봇 확인을 시작해 두면 입력하는 동안 끝난다 (첫 화면 그리기와는 겹치지 않게) */}
        <form className={styles.form} onSubmit={onSubmit} onFocus={prefetchCaptcha}>
          <label className={styles.field}>
            이메일
            <input className={styles.input} name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
          </label>
          <label className={styles.field}>
            비밀번호
            <input className={styles.input} name="password" type="password" autoComplete="current-password" required />
          </label>
          <Link to="/forgot" className={styles.forgot}>
            비밀번호를 잊으셨나요?
          </Link>
          <button type="submit" className={styles.primary} disabled={notReady || pending}>
            {pending ? '로그인 중…' : '로그인'}
          </button>
        </form>

        <p className={styles.note}>
          로그인하면 지금까지의 기록이 이어지고 내 페이스로 더 정확하게 추천받아요. 같은 이메일이면 카카오·구글 어느 쪽으로 들어와도 같은 계정이에요.
        </p>
      </main>
    </div>
  )
}
