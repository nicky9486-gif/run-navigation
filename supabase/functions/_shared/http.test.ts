import { describe, expect, it, vi } from 'vitest'

vi.mock('npm:@supabase/supabase-js@2.115.0', () => ({ createClient: () => ({}) }))
const { allowOrigin } = await import('./http.ts')

describe('CORS 허용 주소', () => {
  it('우리 웹앱 주소는 그대로 허용', () => {
    expect(allowOrigin('https://run-navigation.vercel.app')).toBe('https://run-navigation.vercel.app')
    expect(allowOrigin('http://localhost:5180')).toBe('http://localhost:5180')
  })
  it('다른 사이트나 Origin 없음은 운영 주소로 (브라우저가 응답을 막는다)', () => {
    expect(allowOrigin('https://evil.example.com')).toBe('https://run-navigation.vercel.app')
    expect(allowOrigin(null)).toBe('https://run-navigation.vercel.app')
  })
})
