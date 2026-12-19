const DEFAULT_PATH_AFTER_LOGIN = '/dashboard'
// 相対パスを解決するためだけの仮のオリジン
const PLACEHOLDER_ORIGIN = 'http://internal.invalid'

/**
 * ログイン後の戻り先として使えるアプリ内パスだけを返す。
 * 外部サイトへ飛ばされる URL（//evil.example など）や、ログイン画面自身は undefined にする。
 */
export function toSafeRedirectPath(value: unknown): string | undefined {
    if (typeof value !== 'string' || !value.startsWith('/')) return undefined
    let url: URL
    try {
        url = new URL(value, PLACEHOLDER_ORIGIN)
    } catch {
        return undefined
    }
    const path = url.pathname + url.search + url.hash
    // 正規化後に // で始まるパス（/.//evil.example など）も外部 URL として解釈される
    if (url.origin !== PLACEHOLDER_ORIGIN || path.startsWith('//')) return undefined
    if (/^\/login\/?$/.test(url.pathname)) return undefined
    return path
}

/** ログイン画面の search パラメータ。既定の戻り先なら URL を汚さないよう省く。 */
export function loginSearchFor(currentPath: string): { redirect?: string } {
    const redirect = toSafeRedirectPath(currentPath)
    return redirect && redirect !== DEFAULT_PATH_AFTER_LOGIN ? { redirect } : {}
}

export function pathAfterLogin(redirect: string | undefined): string {
    return toSafeRedirectPath(redirect) ?? DEFAULT_PATH_AFTER_LOGIN
}
