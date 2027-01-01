import { authClient } from '~/lib/auth-client'
import { describeDevice } from './device-name'

// パスワードでログインした直後だけ、登録を1回すすめる
const PENDING_KEY = 'hudeato:passkey-offer'
const offeredKey = (userId: string) => `hudeato:passkey-offered:${userId}`

export const isPasskeySupported = () =>
  typeof window !== 'undefined' && typeof window.PublicKeyCredential === 'function'

/** 入力欄の自動入力の候補にパスキーを出せるか */
export async function canAutofillPasskey() {
  if (!isPasskeySupported()) return false
  return (await window.PublicKeyCredential.isConditionalMediationAvailable?.()) ?? false
}

/** この端末の指紋や顔で登録できるか */
const hasPlatformAuthenticator = async () =>
  isPasskeySupported() &&
  window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()

export const addPasskey = () =>
  authClient.passkey.addPasskey({ name: describeDevice(navigator.userAgent) })

export function requestPasskeyOffer() {
  try {
    window.sessionStorage.setItem(PENDING_KEY, '1')
  } catch {
    // 覚えられなければ、すすめないだけ
  }
}

/** すすめるなら true。1人につき1回だけ */
export async function takePasskeyOffer(userId: string): Promise<boolean> {
  try {
    if (window.sessionStorage.getItem(PENDING_KEY) !== '1') return false
    window.sessionStorage.removeItem(PENDING_KEY)
    if (window.localStorage.getItem(offeredKey(userId))) return false
    if (!(await hasPlatformAuthenticator())) return false
    const { data } = await authClient.passkey.listUserPasskeys()
    if (!data || data.length > 0) return false
    window.localStorage.setItem(offeredKey(userId), '1')
    return true
  } catch {
    return false
  }
}
