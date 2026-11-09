import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { AuthContext, type AuthState } from './AuthContext'
import { callbackOutcome, ensureSession, loadNickname, signInWithProvider } from './authActions'
import { authErrorMessage } from './errors'

let retryStarted = false

/**
 * 익명 여부는 사용자 정보가 아니라 토큰(JWT)으로 판단한다. RLS가 보는 값이 토큰이기 때문이다.
 * 이메일 가입은 updateUser 직후 사용자 정보만 먼저 비익명이 되고 토큰은 새로고침 전까지 익명이다 (spike S7).
 */
function tokenIsAnonymous(session: Session | null): boolean {
  if (!session) return true
  try {
    const payload = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(payload)).is_anonymous === true
  } catch {
    return session.user.is_anonymous ?? true
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthState['status']>('loading')
  const [session, setSession] = useState<Session | null>(null)
  const [nickname, setNickname] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(
    callbackOutcome && 'message' in callbackOutcome ? callbackOutcome.message : null,
  )

  const syncProfile = useCallback(async (next: Session | null) => {
    if (!next || tokenIsAnonymous(next)) {
      setNickname(null)
      return
    }
    try {
      setNickname(await loadNickname(next.user))
    } catch (e) {
      setError(authErrorMessage(e))
    }
  }, [])

  useEffect(() => {
    // 연결이 거부된 카카오·구글은 같은 수단의 로그인으로 바로 넘긴다
    if (callbackOutcome && 'retryWith' in callbackOutcome) {
      if (!retryStarted) {
        retryStarted = true
        signInWithProvider(callbackOutcome.retryWith).catch((e) => setError(authErrorMessage(e)))
      }
      return
    }

    let active = true
    const { data: listener } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      // 콜백 안에서 supabase 호출을 기다리면 교착될 수 있어 다음 틱으로 미룬다
      setTimeout(() => {
        if (!active) return
        void syncProfile(next)
        if (event === 'SIGNED_OUT') {
          ensureSession().catch((e) => setError(authErrorMessage(e)))
        }
      }, 0)
    })

    ensureSession()
      .then(async () => {
        const { data } = await supabase.auth.getSession()
        if (!active) return
        setSession(data.session)
        setStatus('ready')
        await syncProfile(data.session)
      })
      .catch((e) => {
        if (!active) return
        setStatus('error')
        setError(authErrorMessage(e))
      })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [syncProfile])

  const value = useMemo<AuthState>(
    () => ({
      status,
      user: session?.user ?? null,
      isAnonymous: tokenIsAnonymous(session),
      nickname,
      error,
      clearError: () => setError(null),
    }),
    [status, session, nickname, error],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
