// better-auth が返す失敗を、その場で直せる日本語にする

export interface AuthFailure {
  code?: string
  status?: number
}

export type AuthAction =
  | 'signIn'
  | 'signUp'
  | 'requestReset'
  | 'resetPassword'
  | 'changePassword'
  | 'deleteAccount'
  | 'passkey'
  | 'generic'

export type CredentialField = 'email' | 'password'

export interface AuthMessage {
  message: string
  /** 直す入力欄 */
  fields: CredentialField[]
}

export const NETWORK_MESSAGE = 'つながりませんでした。通信環境を確認して、もう一度お試しください'

const both: CredentialField[] = ['email', 'password']

const BY_CODE: Record<string, AuthMessage> = {
  INVALID_EMAIL_OR_PASSWORD: { message: 'メールアドレスかパスワードが違います', fields: both },
  INVALID_EMAIL: { message: 'メールアドレスの形を確かめてください', fields: ['email'] },
  // 登録の有無を言い切らない
  USER_ALREADY_EXISTS: {
    message: 'このメールアドレスでは登録できません。ログインをお試しください',
    fields: ['email'],
  },
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: {
    message: 'このメールアドレスでは登録できません。ログインをお試しください',
    fields: ['email'],
  },
  PASSWORD_TOO_SHORT: { message: 'パスワードは8文字以上にしてください', fields: ['password'] },
  PASSWORD_TOO_LONG: { message: 'パスワードは128文字以内にしてください', fields: ['password'] },
  INVALID_TOKEN: {
    message: 'このリンクは使えなくなっています。もう一度メールを送ってください',
    fields: [],
  },
  PASSKEY_NOT_FOUND: { message: 'このパスキーは登録されていません', fields: [] },
  SESSION_EXPIRED: {
    message: '安全のため、一度ログアウトしてログインし直してから、もう一度お試しください',
    fields: [],
  },
  SESSION_NOT_FRESH: {
    message: '安全のため、一度ログアウトしてログインし直してから、もう一度お試しください',
    fields: [],
  },
  FAILED_TO_UNLINK_LAST_ACCOUNT: {
    message: 'ログインの手段がなくなるため、解除できません。先にパスワードを設定してください',
    fields: [],
  },
}

const FALLBACK: Record<AuthAction, string> = {
  signIn: 'ログインできませんでした。もう一度お試しください',
  signUp: '登録できませんでした。もう一度お試しください',
  requestReset: 'メールを送れませんでした。もう一度お試しください',
  resetPassword: 'パスワードを変えられませんでした。もう一度お試しください',
  changePassword: 'パスワードを変えられませんでした。もう一度お試しください',
  deleteAccount: 'アカウントを削除できませんでした。もう一度お試しください',
  passkey: 'パスキーを使えませんでした。メールアドレスとパスワードでもログインできます',
  generic: 'うまくいきませんでした。もう一度お試しください',
}

export function describeAuthError(
  error: AuthFailure | null | undefined,
  action: AuthAction,
): AuthMessage {
  // 応答が無いのは、通信できなかったとき
  if (!error?.status) return { message: NETWORK_MESSAGE, fields: [] }
  if (error.status === 429) {
    return { message: '試行が続いたため、少し止めています。1分ほど待ってください', fields: [] }
  }
  if (error.code === 'INVALID_PASSWORD') {
    return {
      message: action === 'changePassword' ? '今のパスワードが違います' : 'パスワードが違います',
      fields: ['password'],
    }
  }
  const known = error.code ? BY_CODE[error.code] : undefined
  if (known) return known
  if (error.status >= 500) {
    return { message: 'サーバーで問題が起きました。少し待って、もう一度お試しください', fields: [] }
  }
  return { message: FALLBACK[action], fields: [] }
}
