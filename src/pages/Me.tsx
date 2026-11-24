import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { isAdmin } from '../admin/kpi'
import { useAuth } from '../auth/AuthContext'
import { signOut } from '../auth/authActions'
import { authErrorMessage } from '../auth/errors'
import { DeleteAccount, PasswordChange } from '../components/AccountSettings'
import { BackHeader } from '../components/BackHeader'
import { ContactLink } from '../components/ContactLink'
import { formatPace, pickDefaultPace } from '../lib/pace'
import { usePaceData } from '../pace/usePaceData'
import styles from '../styles/Auth.module.css'
import paceStyles from '../styles/Pace.module.css'

function AppliedPace({ userId, canEdit }: { userId: string; canEdit: boolean }) {
  const { state, reload } = usePaceData(userId)
  if (state.status === 'idle' || state.status === 'loading') {
    return <div className={styles.skeleton} aria-busy="true" aria-label="페이스 불러오는 중" />
  }
  if (state.status === 'error') {
    return (
      <p className={styles.cardText}>
        페이스를 불러오지 못했어요.{' '}
        <button type="button" className={styles.secondary} onClick={reload}>
          다시 시도
        </button>
      </p>
    )
  }
  const { pace, defaults, gender, birthYear } = state.data
  return (
    <div>
      {pace ? (
        <p className={paceStyles.summary}>
          평소 <strong>{formatPace(pace.normal_sec_per_km)}</strong>/km
          {' · '}
          {pace.sprint_sec_per_km ? (
            <>
              전력 <strong>{formatPace(pace.sprint_sec_per_km)}</strong>/km
            </>
          ) : (
            '전력 미입력'
          )}
        </p>
      ) : (
        <p className={paceStyles.summary}>
          기본 페이스 <strong>{formatPace(pickDefaultPace(defaults, gender, birthYear))}</strong>/km
          <br />
          <span className={styles.cardText}>{gender && birthYear ? '연령·성별 평균' : '연령·성별을 몰라서 30대 여성 평균'}을 쓰고 있어요</span>
        </p>
      )}
      {canEdit && (
        <div className={styles.links}>
          <Link to="/pace">{pace ? '페이스 수정' : '내 페이스 입력하기'}</Link>
        </div>
      )}
    </div>
  )
}

const PROVIDER_LABEL: Record<string, string> = { kakao: '카카오', google: '구글', email: '이메일' }

/** 관리자에게만 대시보드 링크를 보여준다 (실제 보호는 서버의 admin_kpi 검사) */
function AdminLink() {
  const [admin, setAdmin] = useState(false)
  useEffect(() => {
    let active = true
    isAdmin()
      .then((ok) => active && setAdmin(ok))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])
  return admin ? (
    <div className={styles.links}>
      <Link to="/admin">관리자 · KPI 대시보드</Link>
    </div>
  ) : null
}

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

        {auth.status === 'ready' && auth.isAnonymous && auth.user && (
          <section className={styles.card} aria-labelledby="guest-pace-title">
            <h2 id="guest-pace-title" className={styles.cardTitle}>
              지금 적용 중인 페이스
            </h2>
            <AppliedPace userId={auth.user.id} canEdit={false} />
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
            <AppliedPace userId={auth.user!.id} canEdit />
            <AdminLink />
            <button type="button" className={styles.secondary} disabled={pending} onClick={onSignOut}>
              {pending ? '로그아웃 중…' : '로그아웃'}
            </button>
          </section>
        )}

        {auth.status === 'ready' && !auth.isAnonymous && providers.includes('email') && <PasswordChange />}
        {auth.status === 'ready' && !auth.isAnonymous && <DeleteAccount />}

        {/* 로그인 여부와 상관없이 문의는 항상 열어 둔다 */}
        <p className={styles.contact}>
          궁금한 점이나 불편한 점이 있나요? <ContactLink />
        </p>
      </main>
    </div>
  )
}
