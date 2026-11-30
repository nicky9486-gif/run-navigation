// 회원 탈퇴. 계정 삭제는 서버 권한(service_role)이 필요해서 Edge Function에서 한다.
// POST {} (본인 계정만. 삭제 대상은 검증된 토큰의 사용자)
// 지워지는 것: 계정·이메일(auth.users), 닉네임(profiles), 페이스·성별·출생연도(pace_profiles) — CASCADE
// 남는 것: 검색·추천·탑승 기록은 user_id가 NULL이 되어 누구 것인지 알 수 없는 통계로 남는다 (ON DELETE SET NULL, 개인정보처리방침 2항)
import { authenticate, CORS, fail, json, serve } from '../_shared/http.ts'

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'POST only')

  const auth = await authenticate(req)
  if (!auth) return fail(401, 'unauthorized', 'sign in first')
  const { userId, db } = auth

  try {
    // 관리자 계정을 실수로 지우면 대시보드에 들어갈 사람이 없어진다 → SQL Editor에서 관리자 해제 후 탈퇴
    const admin = await db.from('admins').select('user_id').eq('user_id', userId).maybeSingle()
    if (admin.error) throw admin.error
    if (admin.data) return fail(409, 'admin_account', 'remove admin role before deleting this account')

    const { error } = await db.auth.admin.deleteUser(userId)
    if (error) throw error
    return json(200, { deleted: true })
  } catch (e) {
    console.error(e)
    return fail(500, 'internal_error', 'account deletion failed')
  }
})
