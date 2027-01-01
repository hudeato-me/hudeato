import { describe, expect, it, vi } from 'vitest'
import { createOutbox, type OutboxEntry } from './outbox'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

// 送信の完了を手で進められるようにする
const deferred = () => {
    let resolve!: (value?: unknown) => void
    let reject!: (error: unknown) => void
    const promise = new Promise((res, rej) => {
        resolve = res
        reject = rej
    })
    return { promise, resolve, reject }
}

const entry = (id: string): OutboxEntry<string> => ({ id, payload: id })

describe('createOutbox', () => {
    it('積んだ順に1件ずつ送り、前の結果を後の記録が読める', async () => {
        const calls: string[] = []
        const outbox = createOutbox<string>({
            send: async ({ id }, result) => {
                calls.push(`${id}:${String(result('a') ?? '')}`)
                return id === 'a' ? 'log-a' : null
            },
            isRetryable: () => false,
        })
        outbox.push(entry('a'))
        outbox.push(entry('undo'))
        await flush()
        expect(calls).toEqual(['a:', 'undo:log-a'])
        expect(outbox.size()).toBe(0)
    })

    it('届かなければ間を空けて送り直し、後ろを追い越させない', async () => {
        const calls: string[] = []
        let failures = 2
        const waits: number[] = []
        const outbox = createOutbox<string>({
            send: async ({ id }) => {
                calls.push(id)
                if (id === 'a' && failures-- > 0) throw new Error('offline')
            },
            isRetryable: () => true,
            wait: async (ms) => void waits.push(ms),
        })
        outbox.push(entry('a'))
        outbox.push(entry('b'))
        await flush()
        expect(calls).toEqual(['a', 'a', 'a', 'b'])
        expect(waits.slice(0, 2)).toEqual([1000, 2000])
    })

    it('直らない失敗は捨てて次へ進む', async () => {
        const dropped = vi.fn()
        const calls: string[] = []
        const outbox = createOutbox<string>({
            send: async ({ id }) => {
                calls.push(id)
                if (id === 'a') throw new Error('404')
            },
            isRetryable: () => false,
            onDrop: ({ id }) => dropped(id),
        })
        outbox.push(entry('a'))
        outbox.push(entry('b'))
        await flush()
        expect(calls).toEqual(['a', 'b'])
        expect(dropped).toHaveBeenCalledWith('a')
    })

    it('送る前なら取り下げられ、送っている最中は取り下げられない', async () => {
        const first = deferred()
        const calls: string[] = []
        const outbox = createOutbox<string>({
            send: async ({ id }) => {
                calls.push(id)
                if (id === 'a') await first.promise
            },
            isRetryable: () => false,
        })
        outbox.push(entry('a'))
        outbox.push(entry('b'))
        expect(outbox.cancel('a')).toBe(false)
        expect(outbox.cancel('b')).toBe(true)
        first.resolve()
        await flush()
        expect(calls).toEqual(['a'])
    })

    it('オフラインの間は保存して待ち、再開すると届ける', async () => {
        let offline = true
        let saved: OutboxEntry<string>[] = []
        const calls: string[] = []
        const onDrain = vi.fn()
        const outbox = createOutbox<string>({
            send: async ({ id }) => void calls.push(id),
            isRetryable: () => true,
            isOffline: () => offline,
            save: (entries) => (saved = entries),
            onDrain,
        })
        outbox.push(entry('a'))
        await flush()
        expect(calls).toEqual([])
        expect(saved.map((item) => item.id)).toEqual(['a'])

        offline = false
        outbox.resume()
        await flush()
        expect(calls).toEqual(['a'])
        expect(saved).toEqual([])
        expect(onDrain).toHaveBeenCalledTimes(1)
    })

    it('保存してあった記録は、再開すると送る', async () => {
        const calls: string[] = []
        const outbox = createOutbox<string>({
            send: async ({ id }) => void calls.push(id),
            isRetryable: () => true,
            load: () => [entry('old')],
        })
        outbox.resume()
        await flush()
        expect(calls).toEqual(['old'])
    })
})
