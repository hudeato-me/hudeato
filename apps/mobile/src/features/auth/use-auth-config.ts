import type { AuthConfig } from '@hudeato/schema'
import { useEffect, useState } from 'react'
import { client, parseResponse } from '~/lib/api-client'

const NONE: AuthConfig = { google: false, passkey: false, passwordReset: false }

/**
 * サーバーで使えるログインの手段。分かるまでは何も足さない
 * （押せないボタンを出さないため。取れなくてもメールでは入れる）。
 */
export function useAuthConfig(): AuthConfig {
  const [config, setConfig] = useState(NONE)
  useEffect(() => {
    let isStale = false
    parseResponse(client.api['auth-config'].$get())
      .then((response) => {
        if (!isStale) setConfig(response)
      })
      .catch(() => {})
    return () => {
      isStale = true
    }
  }, [])
  return config
}
