// Cloudflare Turnstile (공개 사이트 키. 비밀 키는 Supabase Auth 설정에만 있다)
const SITE_KEY = '0x4AAAAAAF97Q-16qWaKA_zl'
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface Turnstile {
  render: (el: HTMLElement, options: Record<string, unknown>) => string
  remove: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

// Supabase가 토큰을 거부할 때와 같은 코드를 써서 같은 안내를 보여준다 (auth/errors.ts)
const captchaError = () => Object.assign(new Error('captcha_failed'), { code: 'captcha_failed' })

let loading: Promise<Turnstile> | null = null

function load(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile)
    const script = document.createElement('script')
    script.src = SCRIPT
    script.async = true
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(captchaError()))
    script.onerror = () => reject(captchaError())
    document.head.append(script)
  }).catch((e) => {
    loading = null // 다음 시도에서 다시 불러온다
    throw e
  })
  return loading
}

/**
 * Supabase Auth의 CAPTCHA 검사용 일회용 토큰. 익명 접속·이메일 가입·이메일 로그인 직전에 하나씩 받는다.
 * 보통은 화면에 아무것도 보이지 않고, Cloudflare가 확인이 더 필요하다고 볼 때만 오른쪽 아래에 확인 상자가 뜬다.
 */
export async function captchaToken(): Promise<string> {
  const turnstile = await load()
  return new Promise((resolve, reject) => {
    const box = document.createElement('div')
    box.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:1000'
    document.body.append(box)
    let id = ''
    const done = (finish: () => void) => {
      finish()
      // 콜백 안에서 바로 지우면 위젯이 경고를 내서 한 박자 뒤에 정리한다
      setTimeout(() => {
        turnstile.remove(id)
        box.remove()
      })
    }
    id = turnstile.render(box, {
      sitekey: SITE_KEY,
      action: 'auth',
      callback: (token: string) => done(() => resolve(token)),
      'error-callback': () => done(() => reject(captchaError())),
      'timeout-callback': () => done(() => reject(captchaError())),
    })
  })
}
