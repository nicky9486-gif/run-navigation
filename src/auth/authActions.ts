import { FunctionsHttpError, type User } from '@supabase/supabase-js'
import { initialCallbackError, supabase } from '../lib/supabase'
import { captchaToken, whenIdle } from './captcha'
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
    // 첫 방문: 익명 접속용 봇 확인은 화면이 그려진 뒤에 (docs/perf.md)
    await whenIdle()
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

/**
 * 익명 계정을 이메일 계정으로 바꾼다.
 * 가입 이메일 인증이 켜져 있으면 인증 메일만 보내고 'check_email'을 돌려준다. 비밀번호는 메일 링크로 돌아온 뒤 정한다
 * (Supabase 규칙: 익명 계정은 이메일 인증을 마친 뒤에 비밀번호를 정할 수 있다). 인증이 꺼져 있으면 바로 끝낸다
 */
export async function signUpWithEmail(nickname: string, email: string, password: string): Promise<'done' | 'check_email'> {
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  if (!user) {
    const { data: signed, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { nickname }, captchaToken: await captchaToken(), emailRedirectTo: `${window.location.origin}/me` },
    })
    if (error) throw error
    return signed.session ? 'done' : 'check_email'
  }
  // 이미 인증까지 마친 같은 이메일이면 이메일 단계는 건너뛴다
  if (user.email !== email || !user.email_confirmed_at) {
    const { data: updated, error } = await supabase.auth.updateUser(
      { email, data: { nickname } },
      { emailRedirectTo: `${window.location.origin}/signup?step=password` },
    )
    if (error) throw error
    // 익명 계정은 이메일이 바로 붙지만 인증 전(email_confirmed_at 없음)이라, 여기서 비밀번호를 정하면 validation_failed가 난다
    if (updated.user?.email !== email || !updated.user.email_confirmed_at) return 'check_email'
  }
  await setPassword(password)
  return 'done'
}

/** 비밀번호를 정하고 새 토큰을 받는다 (updateUser는 새 JWT를 주지 않아 is_anonymous가 남는다, spike S7) */
export async function setPassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
  const { error: refreshError } = await supabase.auth.refreshSession()
  if (refreshError) throw refreshError
}

/** 가입하던 창에서: 이메일 인증이 끝났으면(다른 기기에서 링크를 눌렀어도) 입력해 둔 비밀번호로 가입을 마친다 */
export async function finishEmailSignup(password: string): Promise<boolean> {
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user?.email_confirmed_at) return false
  await setPassword(password)
  return true
}

/** 비밀번호 찾기: 재설정 링크 메일. 가입 여부는 알려 주지 않는다(없는 이메일도 같은 안내) */
export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
    captchaToken: await captchaToken(),
  })
  if (error) throw error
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
