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

/** 첫 화면 그리기(지도 포함)와 경쟁하지 않게 페이지 로드가 끝나고 1.5초 뒤 한가할 때까지 기다린다 (Turnstile 문서가 220KB라 첫 그리기와 겹치면 크게 느려진다) */
export function whenIdle(): Promise<void> {
  return new Promise((resolve) => {
    const idle = () =>
      setTimeout(() => (window.requestIdleCallback ? window.requestIdleCallback(() => resolve(), { timeout: 1000 }) : resolve()), 1500)
    if (document.readyState === 'complete') return idle()
    const cap = setTimeout(idle, 3000)
    window.addEventListener('load', () => (clearTimeout(cap), idle()), { once: true })
  })
}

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
  const early = prefetched
  prefetched = null
  if (early && Date.now() - early.at < PREFETCH_TTL_MS) {
    try {
      return await early.token
    } catch {
      // 미리 받기가 실패했으면 지금 다시 받는다
    }
  }
  return solve()
}

// Turnstile 토큰은 300초 유효하고 한 번만 쓸 수 있다. 여유를 두고 4분까지만 미리 받은 것을 쓴다
const PREFETCH_TTL_MS = 240_000
let prefetched: { token: Promise<string>; at: number } | null = null

/** 확인에 몇 초 걸리므로 입력을 시작할 때 미리 받아 두어, 버튼을 누른 뒤 기다리지 않게 한다 */
export function prefetchCaptcha(): void {
  if (prefetched && Date.now() - prefetched.at < PREFETCH_TTL_MS) return
  const token = solve()
  token.catch(() => {
    if (prefetched?.token === token) prefetched = null
  })
  prefetched = { token, at: Date.now() }
}

async function solve(): Promise<string> {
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
