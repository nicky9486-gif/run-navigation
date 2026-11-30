import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { finishEmailSignup, setPassword, signUpWithEmail } from '../auth/authActions'
import { authErrorMessage } from '../auth/errors'
import { BackHeader } from '../components/BackHeader'
import { SocialButtons } from '../components/SocialButtons'
import { landedWithAuthCode } from '../lib/supabase'
import styles from '../styles/Auth.module.css'

const MIN_PASSWORD = 8

export function Signup() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 인증 메일을 보낸 주소 (가입 이메일 인증이 켜져 있을 때)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [params] = useSearchParams()
  // 인증 메일 링크로 돌아오면 이메일은 확인된 상태 → 비밀번호만 정하면 가입 완료
  const passwordStep = params.get('step') === 'password'
  const passwordRef = useRef('')

  // 인증 메일을 보낸 뒤: 링크를 어느 기기에서 누르든 이 창이 인증 완료를 알아채고 가입을 마친다
  useEffect(() => {
    if (!sentTo) return
    let busy = false
    const check = async () => {
      if (busy) return
      busy = true
      try {
        if (await finishEmailSignup(passwordRef.current)) navigate('/me', { replace: true })
      } catch (e) {
        setError(authErrorMessage(e))
      } finally {
        busy = false
      }
    }
    const timer = window.setInterval(check, 4000)
    window.addEventListener('focus', check)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [sentTo, navigate])

  if (auth.status === 'ready' && !auth.isAnonymous && !passwordStep) return <Navigate to="/me" replace />
  if (passwordStep) return <PasswordStep />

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
      if ((await signUpWithEmail(nickname, email, password)) === 'check_email') {
        passwordRef.current = password
        setSentTo(email)
        setPending(false)
        return
      }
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

        {sentTo && (
          <section className={styles.card} aria-labelledby="verify-title" role="status">
            <h2 id="verify-title" className={styles.cardTitle}>
              메일함을 확인해 주세요
            </h2>
            <p className={styles.cardText}>
              {sentTo}로 인증 메일을 보냈어요. 메일 속 링크를 누르면 이 화면에서 가입이 자동으로 끝나요(휴대폰에서 눌러도 돼요). 메일이 안 보이면 스팸함도 확인해 주세요.
            </p>
          </section>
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

/** 인증 메일 링크로 돌아온 뒤: 비밀번호를 정하면 가입 완료 (기록은 그대로 이어진다) */
function PasswordStep() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const password = String(form.get('password'))
    if (password.length < MIN_PASSWORD) return setError(`비밀번호는 ${MIN_PASSWORD}자 이상이어야 해요.`)
    if (password !== String(form.get('confirm'))) return setError('두 비밀번호가 같지 않아요.')
    setPending(true)
    setError(null)
    try {
      await setPassword(password)
      navigate('/me', { replace: true })
    } catch (e) {
      setError(authErrorMessage(e))
      setPending(false)
    }
  }

  // 다른 창에서 이미 가입을 마쳤으면 바로 넘어간다
  if (auth.status === 'ready' && !auth.isAnonymous && !pending) return <Navigate to="/me" replace />
  const verified = auth.status === 'ready' && auth.user?.email && auth.user.email_confirmed_at
  const verifiedElsewhere = !verified && landedWithAuthCode && !auth.error
  return (
    <div className={styles.page}>
      <BackHeader to="/" />
      <main className={styles.main}>
        <h1 className={styles.title}>이메일 인증 완료</h1>
        {auth.status === 'loading' && <div className={`${styles.skeleton} ${styles.skeletonTall}`} aria-busy="true" aria-label="확인하는 중" />}
        {auth.status !== 'loading' && verifiedElsewhere && (
          <section className={styles.card} role="status">
            <p className={styles.cardText}>인증을 마쳤어요. 가입하기를 누른 창(또는 기기)으로 돌아가면 가입이 자동으로 끝나요. 이 창은 닫아도 돼요.</p>
          </section>
        )}
        {auth.status !== 'loading' && !verified && !verifiedElsewhere && (
          <p role="alert" className={styles.error}>
            {auth.error ?? '인증 링크가 만료됐거나 잘못됐어요. 가입을 다시 시도해 주세요.'}
          </p>
        )}
        {verified && (
          <form className={styles.form} onSubmit={onSubmit}>
            <p className={styles.cardText}>{auth.user!.email} 인증을 마쳤어요. 로그인에 쓸 비밀번호를 정하면 가입이 끝나요.</p>
            <label className={styles.field}>
              비밀번호 ({MIN_PASSWORD}자 이상)
              <input className={styles.input} name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} />
            </label>
            <label className={styles.field}>
              비밀번호 확인
              <input className={styles.input} name="confirm" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} />
            </label>
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            <button type="submit" className={styles.primary} disabled={pending}>
              {pending ? '처리 중…' : '가입 완료'}
            </button>
          </form>
        )}
      </main>
    </div>
  )
}
