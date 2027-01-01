import { onAuthChange } from '~/lib/auth-events'
import { loginSearchFor } from '~/lib/login-redirect'
import { createSessionCache } from '~/lib/session-cache'
import type { Session } from '~/types'

const SESSION_REQUEST_TIMEOUT_MS = 10_000
// 覚えた結果を、画面を待たせずに確かめ直すまでの時間
const SESSION_STALE_MS = 60_000

/** 通信エラーやサーバ障害で、ログイン中かどうかを確認できなかったことを表す。 */
export class SessionUnavailableError extends Error {
    constructor(cause?: unknown) {
        super('ログイン状態を確認できませんでした', { cause })
        this.name = 'SessionUnavailableError'
    }
}

/**
 * セッションを取得する。未ログイン・期限切れなら null を返す。
 * 確認自体に失敗したときは「未ログイン」と混同しないよう SessionUnavailableError を投げる。
 */
export async function fetchSession(): Promise<Session | null> {
    // このファイルはアプリの入口に含まれる。認証クライアントは使う画面でだけ読む
    const result = await import('~/lib/auth-client')
        .then(({ authClient }) =>
            authClient.getSession({ fetchOptions: { timeout: SESSION_REQUEST_TIMEOUT_MS } }),
        )
        .catch((cause: unknown) => {
            throw new SessionUnavailableError(cause)
        })
    if (result.error && result.error.status !== 401) {
        throw new SessionUnavailableError(result.error)
    }
    return result.data?.user ? result.data : null
}

// 覚えた相手が変わった・失効したら、画面を作り直して持ち主を確かめる
const handleSessionChange = (next: Session | null) => {
    if (next) {
        window.location.reload()
        return
    }
    const path = window.location.pathname + window.location.search
    const { redirect } = loginSearchFor(path)
    window.location.assign(redirect ? `/login?redirect=${encodeURIComponent(redirect)}` : '/login')
}

const sessionCache = createSessionCache<Session>({
    fetch: fetchSession,
    identify: (session) => session.user.id,
    onChange: handleSessionChange,
    staleAfterMs: SESSION_STALE_MS,
})

if (typeof window !== 'undefined') {
    // サインイン・サインアウト（ほかのタブを含む）で必ず捨てる
    onAuthChange(() => sessionCache.invalidate())
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void sessionCache.revalidate()
    })
}

/**
 * ルートの beforeLoad 用。ログイン中と分かっていれば通信を待たない。
 * サーバー側では人をまたいで覚えないよう、毎回確かめる。
 */
export const getSession = (): Promise<Session | null> =>
    typeof window === 'undefined' ? fetchSession() : sessionCache.get()
