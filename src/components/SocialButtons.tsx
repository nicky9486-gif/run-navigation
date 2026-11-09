import { useState } from 'react'
import { continueWithProvider, type OAuthProvider } from '../auth/authActions'
import { authErrorMessage } from '../auth/errors'
import styles from '../styles/Auth.module.css'

interface Props {
  verb: '로그인' | '가입'
  disabled: boolean
  onError: (message: string) => void
}

// 카카오·구글이 제공한 공식 버튼 이미지를 그대로 쓴다(브랜드 가이드: 비율·문구 변경 금지)
const KAKAO_SRCSET = '/brand/kakao-start-kr@1x.png 1x, /brand/kakao-start-kr@2x.png 2x, /brand/kakao-start-kr@3x.png 3x'
const GOOGLE_SRCSET = '/brand/google-signin-light@1x.png 1x, /brand/google-signin-light@2x.png 2x, /brand/google-signin-light@3x.png 3x'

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
        className={styles.brandButton}
        disabled={busy}
        aria-busy={pending === 'kakao'}
        aria-label={`카카오로 ${verb}`}
        onClick={() => start('kakao')}
      >
        <img src="/brand/kakao-start-kr@1x.png" srcSet={KAKAO_SRCSET} width={336} height={46} alt="" />
      </button>
      <button
        type="button"
        className={styles.brandButton}
        disabled={busy}
        aria-busy={pending === 'google'}
        aria-label={`구글로 ${verb}`}
        onClick={() => start('google')}
      >
        <img src="/brand/google-signin-light@1x.png" srcSet={GOOGLE_SRCSET} width={207} height={46} alt="" />
      </button>
      {pending && (
        <p className={styles.note} role="status">
          {pending === 'kakao' ? '카카오' : '구글'}로 이동하고 있어요…
        </p>
      )}
    </div>
  )
}
