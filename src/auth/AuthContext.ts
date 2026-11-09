import type { User } from '@supabase/supabase-js'
import { createContext, useContext } from 'react'

export interface AuthState {
  status: 'loading' | 'ready' | 'error'
  user: User | null
  isAnonymous: boolean
  nickname: string | null
  error: string | null
  clearError: () => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth는 AuthProvider 안에서만 쓸 수 있습니다')
  return value
}
