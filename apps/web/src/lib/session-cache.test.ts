import { describe, expect, it, vi } from 'vitest'
import { createSessionCache } from './session-cache'

type Session = { token: string }

const setup = (results: Array<Session | null | Error>) => {
  let time = 0
  const fetch = vi.fn(async () => {
    const next = results.shift()
    if (next instanceof Error) throw next
    return next ?? null
  })
  const onChange = vi.fn()
  const cache = createSessionCache<Session>({
    fetch,
    identify: (session) => session.token,
    onChange,
    staleAfterMs: 1000,
    now: () => time,
  })
  return { cache, fetch, onChange, pass: (ms: number) => (time += ms) }
}

describe('ログイン状態の覚え書き', () => {
  it('覚えている間は取り直さない', async () => {
    const { cache, fetch } = setup([{ token: 'a' }])
    await cache.get()
    await expect(cache.get()).resolves.toEqual({ token: 'a' })
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('未ログインと失敗は覚えない', async () => {
    const { cache, fetch } = setup([null, new Error('offline'), { token: 'a' }])
    await expect(cache.get()).resolves.toBeNull()
    await expect(cache.get()).rejects.toThrow('offline')
    await expect(cache.get()).resolves.toEqual({ token: 'a' })
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('捨てたら、次は必ず取り直す', async () => {
    const { cache } = setup([{ token: 'a' }, { token: 'b' }])
    await cache.get()
    cache.invalidate()
    await expect(cache.get()).resolves.toEqual({ token: 'b' })
  })

  it('確認の途中で捨てた結果は覚えない', async () => {
    const { cache, fetch } = setup([{ token: 'a' }, { token: 'b' }])
    const first = cache.get()
    cache.invalidate()
    await first
    await expect(cache.get()).resolves.toEqual({ token: 'b' })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('古くなったら、すぐ返しつつ裏で確かめ、別の人なら知らせる', async () => {
    const { cache, onChange, pass } = setup([{ token: 'a' }, { token: 'b' }])
    await cache.get()
    pass(2000)
    await expect(cache.get()).resolves.toEqual({ token: 'a' })
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith({ token: 'b' }))
    await expect(cache.get()).resolves.toEqual({ token: 'b' })
  })

  it('裏の確認が通信で失敗したら、覚えた内容のまま', async () => {
    const offline = new Error('offline')
    const { cache, onChange, pass } = setup([{ token: 'a' }, offline, offline, offline])
    await cache.get()
    pass(2000)
    await cache.get()
    await cache.revalidate()
    await expect(cache.get()).resolves.toEqual({ token: 'a' })
    expect(onChange).not.toHaveBeenCalled()
  })
})
