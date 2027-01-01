import { AuthConfigSchema, type AuthConfig } from '@hudeato/schema'
import { client } from '~/lib/api-client'

const STORAGE_KEY = 'hudeato:auth-config'
// これ以上は待たせない。使えるか分からない手段は出さずに進める
const REQUEST_TIMEOUT_MS = 2500

const NONE: AuthConfig = { google: false, passkey: false, passwordReset: false }

export const authConfigKey = ['auth-config'] as const

export async function fetchAuthConfig(signal?: AbortSignal): Promise<AuthConfig> {
  const res = await client.api['auth-config'].$get({}, { init: { signal } })
  if (!res.ok) throw new Error(`auth-config: ${res.status}`)
  return AuthConfigSchema.parse(await res.json())
}

const readStored = (): AuthConfig => {
  try {
    const parsed = AuthConfigSchema.safeParse(
      JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null'),
    )
    return parsed.success ? parsed.data : NONE
  } catch {
    return NONE
  }
}

/** ログイン画面を描く前に読む。取れなければ前回の内容を使う（後から項目が増えて画面が動かないように） */
export async function loadAuthConfig(): Promise<AuthConfig> {
  try {
    const config = await fetchAuthConfig(AbortSignal.timeout(REQUEST_TIMEOUT_MS))
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
    return config
  } catch {
    return readStored()
  }
}
