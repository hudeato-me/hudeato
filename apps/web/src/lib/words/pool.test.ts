import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '~/lib/api-error'
import { runPool } from './pool'

describe('まとめて送る', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('同時に送る数を抑える', async () => {
    let running = 0
    let peak = 0
    const done = runPool(
      [1, 2, 3, 4, 5, 6, 7],
      async (item) => {
        peak = Math.max(peak, ++running)
        await new Promise((resolve) => setTimeout(resolve, 10))
        running--
        return item
      },
      { concurrency: 3 },
    )
    await vi.advanceTimersByTimeAsync(100)
    const result = await done
    expect(peak).toBe(3)
    expect(result.done).toHaveLength(7)
  })

  it('回数制限に当たったら、休んで同じものをやり直す', async () => {
    let calls = 0
    const done = runPool(
      ['a'],
      async () => {
        if (++calls < 3) throw new ApiError(429, 'Too Many Requests')
        return 'ok'
      },
      { retryDelayMs: 1000 },
    )
    await vi.advanceTimersByTimeAsync(2500)
    const result = await done
    expect(calls).toBe(3)
    expect(result.done).toEqual([{ item: 'a', value: 'ok' }])
  })

  it('ほかの失敗は集めて、残りを続ける', async () => {
    const onProgress = vi.fn()
    const result = await runPool(
      [1, 2, 3],
      async (item) => {
        if (item === 2) throw new ApiError(500, 'error')
        return item
      },
      { concurrency: 1, onProgress },
    )
    expect(result.done.map((entry) => entry.item)).toEqual([1, 3])
    expect(result.failed.map((entry) => entry.item)).toEqual([2])
    expect(onProgress).toHaveBeenLastCalledWith(3)
  })

  it('中止したら、残りは送らない', async () => {
    const controller = new AbortController()
    const worker = vi.fn(async () => controller.abort())
    const result = await runPool([1, 2, 3], worker, { concurrency: 1, signal: controller.signal })
    expect(worker).toHaveBeenCalledOnce()
    expect(result.skipped).toEqual([2, 3])
  })
})
