const NETWORK_MESSAGE = '通信できませんでした。接続を確認して、もう一度お試しください'

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'メールアドレスかパスワードが違います',
  INVALID_EMAIL: 'メールアドレスの形式を確認してください',
  USER_ALREADY_EXISTS: 'このメールアドレスは登録済みです。ログインに切り替えてください',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    'このメールアドレスは登録済みです。ログインに切り替えてください',
  PASSWORD_TOO_SHORT: 'パスワードは8文字以上にしてください',
  PASSWORD_TOO_LONG: 'パスワードが長すぎます',
  INVALID_PASSWORD: 'パスワードが違います',
  SESSION_EXPIRED: '安全のため、一度ログアウトしてログインし直してから、もう一度お試しください',
}

/** better-auth の失敗を、何をすればよいかが分かる日本語にする。error が無ければ通信の失敗。 */
export function authErrorMessage(error?: { code?: string; status?: number }): string {
  if (!error || !error.status) return NETWORK_MESSAGE
  if (error.status === 429) return '試行が続いたため、一時的に止めています。少し待ってからお試しください'
  const known = error.code ? MESSAGES[error.code] : undefined
  if (known) return known
  if (error.status >= 500) return 'サーバーで問題が起きました。少し待ってからお試しください'
  return '処理できませんでした。入力内容を確認してください'
}
