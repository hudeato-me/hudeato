import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { Platform } from 'react-native'
import { authClient, readCachedUser, type SessionUser } from './auth-client'

export type SessionState =
  | { status: 'loading' }
  // isOffline: サーバーに確かめられず、端末に残ったログイン情報で開いている
  | { status: 'signedIn'; user: SessionUser; isOffline: boolean }
  | { status: 'signedOut' }
  // 確認できず、端末にも情報が無い。未ログインとは区別して再試行を出す
  | { status: 'unavailable' }

type SessionContextValue = {
  state: SessionState
  /** 自分でログアウトしている間は true（ログイン後の戻り先を残さないため） */
  isSigningOut: boolean
  retry: () => Promise<void>
  /** ログアウトする。サーバーに届かず失敗したら false */
  signOut: () => Promise<boolean>
}

const SessionContext = createContext<SessionContextValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const { data, error, isPending, refetch } = authClient.useSession()
  // requested: ログアウトを頼んだ / done: 未ログインになった。次のログインで idle に戻す
  const [signOutPhase, setSignOutPhase] = useState<'idle' | 'requested' | 'done'>('idle')
  const wasSignedOut = useRef(false)

  const state = useMemo<SessionState>(() => {
    if (data?.user) {
      wasSignedOut.current = false
      return { status: 'signedIn', user: data.user, isOffline: false }
    }
    // 取り直し中や通信できないときは、端末の情報で先に画面を出す
    if (isPending || (error && error.status !== 401)) {
      const cachedUser = readCachedUser()
      if (cachedUser) return { status: 'signedIn', user: cachedUser, isOffline: !isPending }
      // ログイン画面を出した後の取り直しでは、画面を消さない
      if (wasSignedOut.current) return { status: 'signedOut' }
      return { status: isPending ? 'loading' : 'unavailable' }
    }
    wasSignedOut.current = true
    return { status: 'signedOut' }
  }, [data, error, isPending])

  const retry = useCallback(async () => {
    await refetch()
  }, [refetch])

  const signOut = useCallback(async () => {
    setSignOutPhase('requested')
    const succeeded = await authClient
      .signOut()
      .then((result) => !result.error)
      .catch(() => false)
    // ネイティブは送信の前に端末の Cookie を消すので、通信に失敗してもログアウトは済んでいる
    if (!succeeded && Platform.OS === 'web') {
      setSignOutPhase('idle')
      return false
    }
    return true
  }, [])

  // ログインし直したら、次のセッション切れでは戻り先を残す
  if (signOutPhase === 'requested' && state.status === 'signedOut') setSignOutPhase('done')
  if (signOutPhase === 'done' && state.status === 'signedIn') setSignOutPhase('idle')
  const isSigningOut = signOutPhase !== 'idle'

  const value = useMemo(
    () => ({ state, isSigningOut, retry, signOut }),
    [state, isSigningOut, retry, signOut],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession() {
  const context = useContext(SessionContext)
  if (!context) throw new Error('SessionProvider の中で使ってください')
  return context
}

/** ログイン中の画面（(app) の中）で使う。 */
export function useCurrentUser(): SessionUser {
  const { state } = useSession()
  if (state.status !== 'signedIn') throw new Error('ログイン中の画面で使ってください')
  return state.user
}
