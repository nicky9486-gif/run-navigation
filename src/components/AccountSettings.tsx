import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { changePassword, deleteAccount } from '../auth/authActions'
import { authErrorMessage } from '../auth/errors'
import styles from '../styles/Auth.module.css'

const MIN_PASSWORD = 8

/** 이메일로 가입한 계정만 (카카오·구글 계정은 비밀번호가 없다) */
export function PasswordChange() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const password = String(form.get('password'))
    if (password.length < MIN_PASSWORD) return setError(`비밀번호는 ${MIN_PASSWORD}자 이상이어야 해요.`)
    if (password !== String(form.get('confirm'))) return setError('두 비밀번호가 같지 않아요.')
    const target = event.currentTarget
    setPending(true)
    setError(null)
    setDone(false)
    try {
      await changePassword(password)
      target.reset()
      setDone(true)
    } catch (e) {
      setError(authErrorMessage(e))
    } finally {
      setPending(false)
    }
  }

  return (
    <section className={styles.card} aria-labelledby="password-title">
      <h2 id="password-title" className={styles.cardTitle}>
        비밀번호 변경
      </h2>
      <form className={styles.form} onSubmit={onSubmit}>
        <label className={styles.field}>
          새 비밀번호 ({MIN_PASSWORD}자 이상)
          <input className={styles.input} name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} />
        </label>
        <label className={styles.field}>
          새 비밀번호 확인
          <input className={styles.input} name="confirm" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} />
        </label>
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        {done && (
          <p role="status" className={styles.cardText}>
            비밀번호를 바꿨어요.
          </p>
        )}
        <button type="submit" className={styles.secondary} disabled={pending}>
          {pending ? '바꾸는 중…' : '비밀번호 바꾸기'}
        </button>
      </form>
    </section>
  )
}

/** 되돌릴 수 없어서 한 번 더 확인받는다 */
export function DeleteAccount() {
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onDelete() {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      await deleteAccount()
      navigate('/', { replace: true })
    } catch (e) {
      setError(authErrorMessage(e))
      setPending(false)
    }
  }

  return (
    <section className={styles.card} aria-labelledby="delete-title">
      <h2 id="delete-title" className={styles.cardTitle}>
        회원 탈퇴
      </h2>
      <p className={styles.cardText}>계정, 이메일, 닉네임, 페이스·성별·출생연도가 바로 삭제되고 되돌릴 수 없어요. 검색·탑승 기록은 누구 것인지 알 수 없는 통계로만 남아요.</p>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {confirming ? (
        <div className={styles.confirmRow}>
          <button type="button" className={styles.danger} disabled={pending} onClick={() => void onDelete()}>
            {pending ? '탈퇴하는 중…' : '탈퇴하기'}
          </button>
          <button type="button" className={styles.secondary} disabled={pending} onClick={() => setConfirming(false)}>
            취소
          </button>
        </div>
      ) : (
        <button type="button" className={styles.danger} onClick={() => setConfirming(true)}>
          회원 탈퇴
        </button>
      )}
    </section>
  )
}
