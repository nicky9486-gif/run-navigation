import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
if (!url || !key) {
  throw new Error('.env.local 에 VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY 가 필요합니다 (.env.example 참고)')
}

export interface CallbackError {
  code: string | null
  description: string | null
}

// OAuth 콜백으로 돌아왔을 때 URL의 에러를 클라이언트가 URL을 정리하기 전에 읽어 둔다 (spike S1·S7)
function readCallbackError(): CallbackError | null {
  const query = new URLSearchParams(window.location.search)
  const hash = new URLSearchParams(window.location.hash.slice(1))
  const pick = (k: string) => hash.get(k) ?? query.get(k)
  if (!pick('error') && !pick('error_code')) return null
  // 사용자가 취소하면 error_code 없이 error=access_denied 만 온다
  return { code: pick('error_code') ?? pick('error'), description: pick('error_description') }
}

export const initialCallbackError = readCallbackError()

// 메일 인증 링크는 성공했을 때만 ?code= 를 붙여 돌려보낸다. 다른 기기·브라우저에서 열면 이 코드로 로그인은 못 해도 인증 자체는 끝난 상태다
export const landedWithAuthCode = new URLSearchParams(window.location.search).has('code')

export const supabase = createClient(url, key, {
  auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true },
})
