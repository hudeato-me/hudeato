import { authClient } from '~/lib/auth-client'
import type { Session } from '~/types'

const SESSION_REQUEST_TIMEOUT_MS = 10_000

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
    const result = await authClient
        .getSession({ fetchOptions: { timeout: SESSION_REQUEST_TIMEOUT_MS } })
        .catch((cause: unknown) => {
            throw new SessionUnavailableError(cause)
        })
    if (result.error && result.error.status !== 401) {
        throw new SessionUnavailableError(result.error)
    }
    return result.data?.user ? result.data : null
}
