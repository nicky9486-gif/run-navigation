import { FunctionsHttpError, type User } from '@supabase/supabase-js'
import { initialCallbackError, supabase } from '../lib/supabase'
import { captchaToken } from './captcha'
import { callbackErrorMessage } from './errors'

export type OAuthProvider = 'kakao' | 'google'

const PENDING_LINK_KEY = 'rn.pendingLink'
// 이미 다른 계정에 있는 카카오·구글이면 연결이 거부된다 (spike S1: identity_already_exists, S7: email_exists)
const RETRY_AS_SIGN_IN = new Set(['identity_already_exists', 'email_exists'])

const redirectTo = () => `${window.location.origin}/me`

function isProvider(value: string | null): value is OAuthProvider {
  return value === 'kakao' || value === 'google'
}

// OAuth 콜백 결과는 페이지를 불러올 때 한 번만 판단한다 (React StrictMode의 이중 실행 대비)
function resolveCallback(): { retryWith: OAuthProvider } | { message: string } | null {
  let pending: string | null = null
  try {
    pending = sessionStorage.getItem(PENDING_LINK_KEY)
    sessionStorage.removeItem(PENDING_LINK_KEY)
  } catch {
    // 저장소를 못 쓰는 브라우저: 재시도 없이 에러만 보여준다
  }
  if (!initialCallbackError) return null
  if (isProvider(pending) && initialCallbackError.code && RETRY_AS_SIGN_IN.has(initialCallbackError.code)) {
    return { retryWith: pending }
  }
  return { message: callbackErrorMessage(initialCallbackError) }
}

export const callbackOutcome = resolveCallback()

let ensuring: Promise<void> | null = null

/** 세션이 없으면 익명으로 로그인한다. 동시에 여러 번 불려도 익명 계정은 하나만 만든다. */
export function ensureSession(): Promise<void> {
  ensuring ??= (async () => {
    const { data } = await supabase.auth.getSession()
    if (data.session) return
    const { error } = await supabase.auth.signInAnonymously({ options: { captchaToken: await captchaToken() } })
    if (error) throw error
  })().finally(() => {
    ensuring = null
  })
  return ensuring
}

export async function signInWithProvider(provider: OAuthProvider): Promise<void> {
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: redirectTo() } })
  if (error) throw error
}

/** 익명이면 지금 계정에 연결해서 기록을 잇고, 아니면 그 수단으로 로그인한다. 성공하면 페이지가 이동한다. */
export async function continueWithProvider(provider: OAuthProvider): Promise<void> {
  const { data } = await supabase.auth.getSession()
  if (!data.session?.user.is_anonymous) {
    await signInWithProvider(provider)
    return
  }
  sessionStorage.setItem(PENDING_LINK_KEY, provider)
  const { error } = await supabase.auth.linkIdentity({ provider, options: { redirectTo: redirectTo() } })
  if (error) {
    sessionStorage.removeItem(PENDING_LINK_KEY)
    throw error
  }
}

/** 익명 계정을 이메일 계정으로 바꾼다. 메일 인증은 꺼져 있다(docs/erd.md 결정 16). */
export async function signUpWithEmail(nickname: string, email: string, password: string): Promise<void> {
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  if (!user) {
    const { error } = await supabase.auth.signUp({ email, password, options: { data: { nickname }, captchaToken: await captchaToken() } })
    if (error) throw error
    return
  }
  // 지난번에 이메일만 바뀌고 비밀번호에서 실패했다면 이메일 단계는 건너뛴다
  if (user.email !== email) {
    const { error } = await supabase.auth.updateUser({ email, data: { nickname } })
    if (error) throw error
  }
  const { error: passwordError } = await supabase.auth.updateUser({ password })
  if (passwordError) throw passwordError
  // updateUser는 새 JWT를 주지 않아 is_anonymous가 true로 남는다 (spike S7)
  const { error: refreshError } = await supabase.auth.refreshSession()
  if (refreshError) throw refreshError
}

/** 기존 이메일 계정으로 로그인한다. 지금 익명 기록은 버린다(docs/erd.md 결정 3). */
export async function signInWithEmail(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken: await captchaToken() } })
  if (error) throw error
}

/** 로그인한 상태에서 비밀번호 바꾸기 (메일 발송이 필요 없다. 비밀번호 찾기와 다름) */
export async function changePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
}

/** 회원 탈퇴. 서버가 계정을 지운 뒤 이 브라우저의 세션도 정리한다(그 뒤 새 익명 세션이 자동으로 생긴다) */
export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account', { body: {} })
  if (error) {
    const code = error instanceof FunctionsHttpError ? await error.context.json().then((b: { error?: string }) => b.error).catch(() => undefined) : undefined
    throw Object.assign(new Error(code ?? 'delete_failed'), { code: code ?? 'delete_failed' })
  }
  // 서버에서 계정이 이미 지워져 토큰이 무효라 서버 로그아웃 대신 이 브라우저 세션만 지운다
  await supabase.auth.signOut({ scope: 'local' })
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

function nicknameFrom(user: User): string | null {
  const fromSignup = user.user_metadata?.nickname
  if (typeof fromSignup === 'string' && fromSignup.trim()) return fromSignup.trim()
  for (const identity of user.identities ?? []) {
    const name = identity.identity_data?.name ?? identity.identity_data?.full_name
    if (typeof name === 'string' && name.trim()) return name.trim()
  }
  return null
}

/** 정식 사용자의 닉네임을 읽고, 비어 있으면 가입 정보(카카오·구글 이름, 가입 때 입력값)로 채운다. */
export async function loadNickname(user: User): Promise<string | null> {
  const { data, error } = await supabase.from('profiles').select('nickname').eq('id', user.id).maybeSingle()
  if (error) throw error
  if (data?.nickname) return data.nickname as string
  const nickname = nicknameFrom(user)
  if (!nickname) return null
  const { error: updateError } = await supabase
    .from('profiles')
    .update({ nickname: nickname.slice(0, 40), updated_at: new Date().toISOString() })
    .eq('id', user.id)
  if (updateError) throw updateError
  return nickname
}
