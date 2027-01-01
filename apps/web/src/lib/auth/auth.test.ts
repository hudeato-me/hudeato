import { describe, expect, it } from 'vitest'
import { describeDevice } from './device-name'
import { describeAuthError, NETWORK_MESSAGE } from './errors'
import { checkCredentials } from './validation'

describe('describeAuthError', () => {
  it('パスワード違いと未登録を区別しない', () => {
    const result = describeAuthError({ status: 401, code: 'INVALID_EMAIL_OR_PASSWORD' }, 'signIn')
    expect(result.message).toBe('メールアドレスかパスワードが違います')
    expect(result.fields).toEqual(['email', 'password'])
  })

  it('応答が無ければ通信の問題として伝える', () => {
    expect(describeAuthError(undefined, 'signIn').message).toBe(NETWORK_MESSAGE)
    expect(describeAuthError({ status: 0 }, 'signUp').message).toBe(NETWORK_MESSAGE)
  })

  it('回数の制限は待つように伝える', () => {
    expect(describeAuthError({ status: 429 }, 'signIn').message).toContain('1分')
  })

  it('知らないコードは操作ごとの文言にする', () => {
    expect(describeAuthError({ status: 400, code: 'X' }, 'signUp').message).toContain('登録できません')
  })
})

describe('checkCredentials', () => {
  it('形のおかしいメールアドレスを止める', () => {
    expect(checkCredentials('a@b', 'password1234', 'signIn')?.fields).toEqual(['email'])
  })

  it('短いパスワードは登録のときだけ止める', () => {
    expect(checkCredentials('a@example.com', 'short', 'signUp')?.fields).toEqual(['password'])
    expect(checkCredentials('a@example.com', 'short', 'signIn')).toBeNull()
  })
})

describe('describeDevice', () => {
  it('ブラウザと OS を短く呼ぶ', () => {
    expect(
      describeDevice(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36 Edg/140',
      ),
    ).toBe('Edge・Mac')
    expect(
      describeDevice(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari・iPhone')
  })

  it('アプリと不明な端末', () => {
    expect(describeDevice('hudeato/1 CFNetwork/1500 Darwin/24.0.0')).toBe('hudeato アプリ（iOS）')
    expect(describeDevice('okhttp/4.12.0')).toBe('hudeato アプリ（Android）')
    expect(describeDevice(null)).toBe('不明な端末')
  })
})
