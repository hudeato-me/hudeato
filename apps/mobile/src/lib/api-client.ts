import type { AppType } from 'api'
import { fetch as expoFetch } from 'expo/fetch'
import { DetailedError, hc, parseResponse } from 'hono/client'
import { Platform } from 'react-native'
import { apiBaseUrl } from './api-base-url'
import { revalidateSession, saveRefreshedCookie, sessionCookie } from './auth-client'

const isWeb = Platform.OS === 'web'

const defaultFetch = globalThis.fetch.bind(globalThis)

// 応答を読みながら受け取れるのは expo/fetch だけなので、SSE を頼むときに使う。
// JSON の呼び出しには使わない（応答の body に触れた後の json() が空になることがあり、
// hono の parseResponse が body を調べる作りと合わない）
const fetchFor = (headers: Headers): typeof fetch =>
  !isWeb && headers.get('accept')?.includes('text/event-stream')
    ? (expoFetch as unknown as typeof fetch)
    : defaultFetch

async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers)
  const cookie = sessionCookie()
  if (cookie) headers.set('cookie', cookie)

  const response = await fetchFor(headers)(String(input), {
    ...init,
    headers,
    // ネイティブは自分で付けた Cookie だけを送り、OS の Cookie 保存領域は使わない
    credentials: isWeb ? 'include' : 'omit',
  })

  saveRefreshedCookie(response.headers.get('set-cookie'), cookie)
  if (response.status === 401) revalidateSession()
  return response
}

/**
 * API クライアント。型は api の AppType から引くので、リクエストと応答の型を手書きしない。
 *
 * @example
 * const sets = await parseResponse(client.api.v1.sets.$get())
 */
export const client = hc<AppType>(apiBaseUrl, { fetch: apiFetch })

// parseResponse は ok でない応答を DetailedError として投げる
export { DetailedError, parseResponse }

export const errorStatus = (error: unknown): number | undefined =>
  error instanceof DetailedError ? error.statusCode : undefined

/** 失敗した応答の本文。zod で読んで、上限超過などを見分ける。 */
export const errorBody = (error: unknown): unknown =>
  error instanceof DetailedError ? (error.detail as { data?: unknown } | undefined)?.data : undefined
