import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { signOut } from '../auth/authActions'
import { authErrorMessage } from '../auth/errors'
import { BackHeader } from '../components/BackHeader'
import styles from '../styles/Auth.module.css'

const PROVIDER_LABEL: Record<string, string> = { kakao: '카카오', google: '구글', email: '이메일' }

export function Me() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSignOut() {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      await signOut()
      navigate('/', { replace: true })
    } catch (e) {
      setError(authErrorMessage(e))
      setPending(false)
    }
  }

  const message = error ?? auth.error
  // 익명에서 이메일로 바꾼 계정은 app_metadata.providers가 비어 있어 실제 연결 목록(identities)을 쓴다
  const providers = [...new Set((auth.user?.identities ?? []).map((i) => i.provider))]

  return (
    <div className={styles.page}>
      <BackHeader />
      <main className={styles.main}>
        <h1 className={styles.title}>내 정보</h1>

        {message && (
          <p role="alert" className={styles.error}>
            {message}
          </p>
        )}

        {auth.status === 'loading' && (
          <div aria-busy="true" aria-label="불러오는 중">
            <div className={`${styles.skeleton} ${styles.skeletonTall}`} />
          </div>
        )}

        {auth.status === 'error' && (
          <section className={styles.card} aria-labelledby="me-error">
            <h2 id="me-error" className={styles.cardTitle}>
              연결하지 못했어요
            </h2>
            <p className={styles.cardText}>네트워크를 확인하고 다시 시도해 주세요.</p>
            <button type="button" className={styles.secondary} onClick={() => window.location.reload()}>
              다시 시도
            </button>
          </section>
        )}

        {auth.status === 'ready' && auth.isAnonymous && (
          <section className={styles.card} aria-labelledby="guest-title">
            <h2 id="guest-title" className={styles.cardTitle}>
              지금은 로그인 없이 쓰는 중이에요
            </h2>
            <p className={styles.cardText}>기록은 이 브라우저에만 남아요. 로그인하면 이렇게 바뀌어요.</p>
            <ul className={styles.list}>
              <li>내 페이스로 판단해서 추천이 정확해져요</li>
              <li>지금까지의 추천·탑승 기록이 그대로 이어져요</li>
              <li>다른 기기에서도 같은 기록을 볼 수 있어요</li>
            </ul>
            <div className={styles.links}>
              <Link to="/login">로그인</Link>
              <Link to="/signup">회원가입</Link>
            </div>
          </section>
        )}

        {auth.status === 'ready' && !auth.isAnonymous && (
          <section className={styles.card} aria-labelledby="member-title">
            <h2 id="member-title" className={styles.cardTitle}>
              {auth.nickname ? `${auth.nickname} 님` : '닉네임 없음'}
            </h2>
            <p className={styles.cardText}>
              로그인 수단: {providers.map((p) => PROVIDER_LABEL[p] ?? p).join(', ') || '없음'}
            </p>
            <p className={styles.cardText}>페이스 설정은 다음 단계에서 만들어요.</p>
            <button type="button" className={styles.secondary} disabled={pending} onClick={onSignOut}>
              {pending ? '로그아웃 중…' : '로그아웃'}
            </button>
          </section>
        )}
      </main>
    </div>
  )
}
