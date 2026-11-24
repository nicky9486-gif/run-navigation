import { KAKAO_CHANNEL_CHAT_URL } from '../lib/contact'

/** 카카오톡 채널 상담 링크. 채운 버튼 대신 글자 링크(화면당 강조 버튼 하나 원칙) */
export function ContactLink({ className }: { className?: string }) {
  return (
    <a className={className} href={KAKAO_CHANNEL_CHAT_URL} target="_blank" rel="noopener noreferrer">
      카카오톡으로 문의하기<span className="visually-hidden"> (새 창)</span>
    </a>
  )
}
