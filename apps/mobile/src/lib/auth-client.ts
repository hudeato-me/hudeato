import { expoClient, getSetCookie, hasBetterAuthCookies } from '@better-auth/expo/client'
import { createAuthClient } from 'better-auth/react'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { apiBaseUrl } from './api-base-url'

const STORAGE_PREFIX = 'hudeato'
const COOKIE_KEY = `${STORAGE_PREFIX}_cookie`
const SESSION_KEY = `${STORAGE_PREFIX}_session_data`

// ネイティブは Cookie を Secure Store に持つ。web ではブラウザが持つので、このプラグインは何もしない
export const authClient = createAuthClient({
  baseURL: apiBaseUrl,
  plugins: [
    expoClient({
      scheme: 'hudeato',
      storagePrefix: STORAGE_PREFIX,
      storage: SecureStore,
    }),
  ],
})

export type SessionUser = (typeof authClient.$Infer.Session)['user']

const isWeb = Platform.OS === 'web'

/** API に付ける Cookie。web はブラウザが付けるので null。 */
export function sessionCookie(): string | null {
  if (isWeb) return null
  return authClient.getCookie().replace(/^;\s*/, '') || null
}

/**
 * API の応答でセッションが延長されたら、新しい Cookie を保存する。
 * 保存しないと、使い続けていても最初の期限でログアウトしてしまう。
 */
export function saveRefreshedCookie(setCookieHeader: string | null, sentCookie: string | null) {
  if (isWeb || !setCookieHeader || !hasBetterAuthCookies(setCookieHeader, 'better-auth')) return
  // 送信後にログアウトや再ログインがあった応答は、古いセッションのものなので捨てる
  if (sessionCookie() !== sentCookie) return
  const previous = SecureStore.getItem(COOKIE_KEY) ?? undefined
  SecureStore.setItem(COOKIE_KEY, getSetCookie(setCookieHeader, previous))
}

/** 端末に残っている直近のログイン情報。起動直後やオフラインで、画面を待たせないために使う。 */
export function readCachedUser(): SessionUser | null {
  if (isWeb || !sessionCookie()) return null
  try {
    const cached: unknown = JSON.parse(SecureStore.getItem(SESSION_KEY) ?? 'null')
    return (cached as { user?: SessionUser } | null)?.user ?? null
  } catch {
    return null
  }
}

/** サーバーにセッションが無いと分かったら、取り直して画面をログインへ移す。 */
export function revalidateSession() {
  authClient.$store.notify('$sessionSignal')
}
