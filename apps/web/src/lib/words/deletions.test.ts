import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushDeletions, scheduleDeletion, scheduleGroupDeletion, UNDO_LIMIT_MS } from './deletions'

describe('削除の取り消し', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('すぐには送らず、知らせが消えた時点で送る', async () => {
    const send = vi.fn(async () => {})
    const deletion = scheduleDeletion('a', send)
    expect(send).not.toHaveBeenCalled()
    await deletion.commit()
    await vi.advanceTimersByTimeAsync(UNDO_LIMIT_MS)
    expect(send).toHaveBeenCalledOnce()
    expect(deletion.undo()).toBe(false)
  })

  it('取り消したら送らない', async () => {
    const send = vi.fn(async () => {})
    const deletion = scheduleDeletion('b', send)
    expect(deletion.undo()).toBe(true)
    await deletion.commit()
    await vi.advanceTimersByTimeAsync(UNDO_LIMIT_MS)
    expect(send).not.toHaveBeenCalled()
  })

  it('知らせが残り続けても、上限の時間で送る', async () => {
    const send = vi.fn(async () => {})
    scheduleDeletion('c', send)
    await vi.advanceTimersByTimeAsync(UNDO_LIMIT_MS)
    expect(send).toHaveBeenCalledOnce()
  })

  it('画面を離れるときは、待たずに1回だけ送る', async () => {
    const send = vi.fn(async () => {})
    scheduleDeletion('d', send)
    await flushDeletions()
    await vi.advanceTimersByTimeAsync(UNDO_LIMIT_MS)
    expect(send).toHaveBeenCalledOnce()
  })
})

describe('まとめた削除', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('1回の取り消しで全部戻り、送らない', async () => {
    const send = vi.fn(async () => {})
    const deletion = scheduleGroupDeletion(['e', 'f'], send)
    expect(deletion.undo()).toBe(true)
    await vi.advanceTimersByTimeAsync(UNDO_LIMIT_MS)
    expect(send).not.toHaveBeenCalled()
  })

  it('画面を離れるときにも送る', async () => {
    const send = vi.fn(async () => {})
    scheduleGroupDeletion(['g', 'h'], send)
    await flushDeletions()
    expect(send).toHaveBeenCalledOnce()
  })
})
