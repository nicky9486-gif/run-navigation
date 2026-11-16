import { useState } from 'react'
import { continueWithProvider, type OAuthProvider } from '../auth/authActions'
import { authErrorMessage } from '../auth/errors'
import styles from '../styles/Auth.module.css'

interface Props {
  verb: '로그인' | '가입'
  disabled: boolean
  onError: (message: string) => void
}

/*
 * 두 버튼을 같은 크기로 맞추려고 공식 버튼 이미지 대신 각 사 가이드가 허용하는 직접 만든 버튼을 쓴다.
 * - 카카오: 배경 #FEE500, 공식 심볼(검정), 문구 검정 85%, 모서리 자유 (카카오 로그인 디자인 가이드)
 * - 구글: 흰 배경 + 1px #747775 테두리, 공식 G 로고 원본 그대로, 문구 #1F1F1F (Sign in with Google 브랜딩 가이드)
 */
// 카카오 제공 kakao_login_light.svg의 심볼 경로 그대로 (viewBox 13 14 22 21)
const KAKAO_SYMBOL =
  'M24.0014 14C17.9241 14 13 18.0219 13 22.9825C13 26.1711 15.0368 28.9728 18.1057 30.5656L17.0681 34.5677C17.0295 34.6871 17.0598 34.8151 17.1424 34.9033C17.2029 34.9659 17.2855 35 17.3653 35C17.4341 35 17.5029 34.9772 17.5607 34.9289L22.0196 31.8171C22.661 31.911 23.3215 31.9622 23.9986 31.9622C30.0732 31.9622 35 27.9403 35 22.9797C35 18.0191 30.0759 14 24.0014 14Z'

export function SocialButtons({ verb, disabled, onError }: Props) {
  const [pending, setPending] = useState<OAuthProvider | null>(null)

  async function start(provider: OAuthProvider) {
    if (pending) return
    setPending(provider)
    try {
      await continueWithProvider(provider)
      // 성공하면 카카오·구글 화면으로 이동하므로 pending을 그대로 둔다(다시 누르기 방지)
    } catch (e) {
      onError(authErrorMessage(e))
      setPending(null)
    }
  }

  const busy = disabled || pending !== null
  return (
    <div className={styles.socialStack}>
      <button
        type="button"
        className={`${styles.brandButton} ${styles.kakao}`}
        disabled={busy}
        aria-busy={pending === 'kakao'}
        aria-label={`카카오로 ${verb}`}
        onClick={() => start('kakao')}
      >
        <svg className={styles.brandLogo} viewBox="13 14 22 21" aria-hidden="true">
          <path d={KAKAO_SYMBOL} fill="#000000" />
        </svg>
        <span>{verb === '로그인' ? '카카오 로그인' : '카카오로 시작하기'}</span>
      </button>
      <button
        type="button"
        className={`${styles.brandButton} ${styles.google}`}
        disabled={busy}
        aria-busy={pending === 'google'}
        aria-label={`구글로 ${verb}`}
        onClick={() => start('google')}
      >
        {/* 공식 아이콘 이미지(40px 칸 가운데 20px이 G 로고)에서 가장자리 테두리만 잘라 보여준다 */}
        <span className={styles.googleLogo} aria-hidden="true">
          <img src="/brand/google-g@3x.png" width={40} height={40} alt="" />
        </span>
        <span>{verb === '로그인' ? 'Google 계정으로 로그인' : 'Google 계정으로 가입'}</span>
      </button>
      {pending && (
        <p className={styles.note} role="status">
          {pending === 'kakao' ? '카카오' : '구글'}로 이동하고 있어요…
        </p>
      )}
    </div>
  )
}
