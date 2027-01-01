import { describe, expect, it, vi } from 'vitest'
import { createOutbox, type Delivery, type OutboxEntry } from './outbox'
import { createEntryStore } from './outbox-store'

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

// タブをまたいで使う保存先の代わり
const sharedStore = () => {
    let saved: OutboxEntry<string>[] = []
    return {
        load: () => structuredClone(saved),
        save: (entries: OutboxEntry<string>[]) => void (saved = structuredClone(entries)),
    }
}

describe('届いたか分からない記録', () => {
    it('一度送った記録は、送り直しを待つ間も取り下げられない', async () => {
        let saved: OutboxEntry<string>[] = []
        const outbox = createOutbox<string>({
            send: async () => {
                throw new Error('返事が無い')
            },
            isRetryable: () => true,
            wait: () => new Promise(() => {}),
            save: (entries) => (saved = entries),
        })
        outbox.push(entry('a'), entry('b'))
        await flush()
        expect(outbox.cancel('a')).toBe(false)
        expect(outbox.cancel('b')).toBe(true)
        expect(saved).toEqual([{ id: 'a', payload: 'a', attempted: true }])
    })
})

describe('保存先を共有する送信箱', () => {
    it('互いの記録を消さない', () => {
        const store = sharedStore()
        const options = { send: async () => {}, isRetryable: () => true, isOffline: () => true, ...store }
        const first = createOutbox<string>(options)
        const second = createOutbox<string>(options)
        first.push(entry('a'))
        second.push(entry('b'))
        first.push(entry('c'))
        expect(store.load().map((item) => item.id)).toEqual(['a', 'b', 'c'])
        expect(second.cancel('a')).toBe(true)
        expect(store.load().map((item) => item.id)).toEqual(['b', 'c'])
    })

    it('順番に鍵を取り、同じ記録を二度送らない', async () => {
        const store = sharedStore()
        let tail: Promise<unknown> = Promise.resolve()
        const exclusive = <T>(task: () => Promise<T>) => {
            const next = tail.then(task)
            tail = next.catch(() => {})
            return next
        }
        const calls: string[] = []
        let offline = true
        const options = {
            send: async ({ id }: OutboxEntry<string>) => void calls.push(id),
            isRetryable: () => true,
            isOffline: () => offline,
            exclusive,
            ...store,
        }
        const first = createOutbox<string>(options)
        const second = createOutbox<string>(options)
        first.push(entry('a'))
        second.push(entry('b'))
        offline = false
        first.resume()
        second.resume()
        await flush()
        expect(calls).toEqual(['a', 'b'])
        expect(store.load()).toEqual([])
    })
})

describe('他のタブがあるときの安全', () => {
    it('他の送信箱が積んだ、二度送ると困る記録は送らない', async () => {
        const store = sharedStore()
        const calls: string[] = []
        const options = {
            send: async ({ id }: OutboxEntry<string>) => void calls.push(id),
            isRetryable: () => true,
            isShareable: (payload: string) => payload.startsWith('swipe'),
            ...store,
        }
        const first = createOutbox<string>(options)
        createOutbox<string>({ ...options, isOffline: () => true }).push(entry('answer'), entry('swipe'))
        first.resume()
        await flush()
        expect(calls).toEqual(['swipe'])
        expect(store.load().map((item) => item.id)).toEqual(['answer'])
    })

    it('届けた記録が保存先に戻って見えても、送り直さない', async () => {
        const store = sharedStore()
        const calls: string[] = []
        const outbox = createOutbox<string>({
            send: async ({ id }) => void calls.push(id),
            isRetryable: () => true,
            ...store,
        })
        outbox.push(entry('a'))
        await flush()
        store.save([entry('a')])
        outbox.resume()
        await flush()
        expect(calls).toEqual(['a'])
    })
})

describe('組の違う記録', () => {
    it('同時に送り、同じ組と組の無い記録は順番を守る', async () => {
        const started: string[] = []
        const pending = new Map<string, () => void>()
        let offline = true
        const outbox = createOutbox<string>({
            send: ({ id }) => {
                started.push(id)
                return new Promise<void>((resolve) => pending.set(id, resolve))
            },
            isRetryable: () => true,
            isOffline: () => offline,
            // 先頭の文字が組。x は組なし
            laneOf: (payload) => (payload.startsWith('x') ? null : payload[0]),
        })
        outbox.push(entry('a1'), entry('b1'), entry('a2'), entry('x'), entry('c1'))
        offline = false
        outbox.resume()
        const finish = async (...ids: string[]) => {
            ids.forEach((id) => pending.get(id)?.())
            await flush()
        }
        expect(started).toEqual(['a1', 'b1'])
        await finish('a1', 'b1')
        expect(started).toEqual(['a1', 'b1', 'a2'])
        await finish('a2')
        expect(started).toEqual(['a1', 'b1', 'a2', 'x'])
        await finish('x')
        expect(started).toEqual(['a1', 'b1', 'a2', 'x', 'c1'])
    })
})

describe('記録の行き先', () => {
    it('届いた・捨てた・取り下げたを知らせる', async () => {
        const first = deferred()
        const outbox = createOutbox<string>({
            send: async ({ id }) => {
                if (id === 'a') return first.promise
                throw new Error('404')
            },
            isRetryable: () => false,
        })
        outbox.push(entry('a'), entry('b'), entry('c'))
        const deliveries: Promise<Delivery>[] = ['a', 'b', 'c'].map((id) => outbox.delivery(id, 1000))
        outbox.cancel('c')
        first.resolve('log')
        const [a, b, c] = await Promise.all(deliveries)
        expect(a).toEqual({ status: 'sent', result: 'log' })
        expect(b.status).toBe('dropped')
        expect(c.status).toBe('cancelled')
    })

    it('すぐ届けられないときは、待たせずに pending を返す', async () => {
        const offline = createOutbox<string>({
            send: async () => {},
            isRetryable: () => true,
            isOffline: () => true,
        })
        offline.push(entry('a'))
        expect(await offline.delivery('a', 60_000)).toEqual({ status: 'pending' })

        const failing = createOutbox<string>({
            send: async () => {
                throw new Error('503')
            },
            isRetryable: () => true,
            wait: () => new Promise(() => {}),
        })
        failing.push(entry('a'))
        expect(await failing.delivery('a', 60_000)).toEqual({ status: 'pending' })
    })
})

describe('createEntryStore', () => {
    it('保存できない環境では、開いている間だけ手元に持つ', () => {
        const store = createEntryStore<string>('key', () => {
            throw new Error('使えない')
        })
        store.save([entry('a')])
        expect(store.load()).toEqual([entry('a')])
    })

    it('壊れた中身は空とみなす', () => {
        const store = createEntryStore<string>('key', () => ({ getItem: () => '{', setItem: () => {} }))
        expect(store.load()).toEqual([])
    })
})

describe('端末の記録を消すとき', () => {
    it('捨てると保存先も空になり、送り直しを待っていたものは送らない', async () => {
        const store = sharedStore()
        const calls: string[] = []
        const outbox = createOutbox<string>({
            send: async ({ id }) => {
                calls.push(id)
                throw new Error('offline')
            },
            isRetryable: () => true,
            wait: () => new Promise(() => {}),
            ...store,
        })
        outbox.push(entry('a'), entry('b'))
        await flush()
        const delivery = outbox.delivery('b', 60_000)
        outbox.clear()
        await flush()
        expect(store.load()).toEqual([])
        expect(calls).toEqual(['a'])
        expect((await delivery).status).not.toBe('sent')
    })

    it('送り切ってから 0 を返し、送れないときは残った件数を返す', async () => {
        const sent = createOutbox<string>({ send: async () => {}, isRetryable: () => true, ...sharedStore() })
        sent.push(entry('a'))
        expect(await sent.flush(1000, 0)).toBe(0)

        const offline = createOutbox<string>({
            send: async () => {},
            isRetryable: () => true,
            isOffline: () => true,
            ...sharedStore(),
        })
        offline.push(entry('a'), entry('b'))
        expect(await offline.flush(1000, 0)).toBe(2)

        const failing = createOutbox<string>({
            send: async () => {
                throw new Error('503')
            },
            isRetryable: () => true,
            wait: () => new Promise(() => {}),
            ...sharedStore(),
        })
        failing.push(entry('a'))
        expect(await failing.flush(20, 0)).toBe(1)
    })

    it('持ち主が送り終えなかった記録は、引き取って送る', async () => {
        const store = sharedStore()
        const calls: string[] = []
        const options = {
            send: async ({ id }: OutboxEntry<string>) => void calls.push(id),
            isRetryable: () => true,
            isShareable: () => false,
            ...store,
        }
        const outbox = createOutbox<string>(options)
        createOutbox<string>({ ...options, isOffline: () => true }).push(entry('answer'))
        expect(await outbox.flush(1000, 0)).toBe(0)
        expect(calls).toEqual(['answer'])
        expect(store.load()).toEqual([])
    })
})
