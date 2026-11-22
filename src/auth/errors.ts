import type { CallbackError } from '../lib/supabase'

const MESSAGES: Record<string, string> = {
  invalid_credentials: '이메일 또는 비밀번호가 맞지 않아요.',
  email_exists: '이미 가입된 이메일이에요. 로그인해 주세요.',
  user_already_exists: '이미 가입된 이메일이에요. 로그인해 주세요.',
  weak_password: '비밀번호가 너무 약해요. 8자 이상으로 정해 주세요.',
  email_address_invalid: '이메일 주소를 확인해 주세요.',
  validation_failed: '입력한 값을 확인해 주세요.',
  over_request_rate_limit: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.',
  anonymous_provider_disabled: '지금은 로그인 없이 쓸 수 없어요. 잠시 후 다시 시도해 주세요.',
  identity_already_exists: '이미 다른 계정에 연결된 계정이에요.',
  access_denied: '로그인을 취소했어요.',
  same_password: '지금 비밀번호와 다른 비밀번호를 입력해 주세요.',
  reauthentication_needed: '보안 설정 때문에 지금은 비밀번호를 바꿀 수 없어요. 다시 로그인한 뒤 시도해 주세요.',
  admin_account: '관리자 계정은 탈퇴할 수 없어요. 관리자 권한을 먼저 해제해 주세요.',
  delete_failed: '탈퇴를 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
  captcha_failed: '자동 가입 방지 확인에 실패했어요. 새로고침한 뒤 다시 시도해 주세요.',
}

const FALLBACK = '문제가 생겼어요. 잠시 후 다시 시도해 주세요.'

export function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code
  return (code && MESSAGES[code]) || FALLBACK
}

export function callbackErrorMessage(error: CallbackError): string {
  return (error.code && MESSAGES[error.code]) || FALLBACK
}
