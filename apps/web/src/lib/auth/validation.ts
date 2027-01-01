import type { AuthMessage } from './errors'

export const PASSWORD_MIN_LENGTH = 8

// 細かい形式はサーバーが確かめる。ここでは打ち間違いだけを止める
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const checkEmail = (email: string): AuthMessage | null => {
  if (!email) return { message: 'メールアドレスを入力してください', fields: ['email'] }
  if (!EMAIL_PATTERN.test(email)) {
    return { message: 'メールアドレスの形を確かめてください', fields: ['email'] }
  }
  return null
}

/** 送る前にその場で分かる間違い。無ければ null */
export function checkCredentials(
  email: string,
  password: string,
  mode: 'signIn' | 'signUp',
): AuthMessage | null {
  const emailProblem = checkEmail(email)
  if (emailProblem) return emailProblem
  if (!password) return { message: 'パスワードを入力してください', fields: ['password'] }
  if (mode === 'signUp' && password.length < PASSWORD_MIN_LENGTH) {
    return { message: `パスワードは${PASSWORD_MIN_LENGTH}文字以上にしてください`, fields: ['password'] }
  }
  return null
}
