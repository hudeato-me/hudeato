// 学習の記録を、画面を待たせずに順番どおり届ける送信箱。
// 届かなかったものは間を空けて送り直し、まだ一度も送っていなければなかったことにもできる。
// 通信と保存先は呼び出し側から受け取るので、単体で試せる。

export interface OutboxEntry<Payload> {
    id: string
    payload: Payload
    /** 一度でも送った。届いたかもしれないので、もう取り下げられない */
    attempted?: boolean
}

/** 記録1件の行き先。pending はまだ届いていない（あとで送る） */
export type Delivery =
    | { status: 'sent'; result: unknown }
    | { status: 'pending' }
    | { status: 'dropped'; error: unknown }
    | { status: 'cancelled' }

export interface OutboxOptions<Payload> {
    /** 1件送る。返した値は、後続の記録が result() で読める（捨てた記録は null） */
    send: (entry: OutboxEntry<Payload>, result: (id: string) => unknown) => Promise<unknown>
    /** 送り直せば届く失敗か。false なら捨てて次へ進む */
    isRetryable: (error: unknown) => boolean
    /** 捨てるときに知らせる */
    onDrop?: (entry: OutboxEntry<Payload>, error: unknown) => void
    /** すべて届け終えた */
    onDrain?: () => void
    /** load と save の両方を渡すと保存先を正とし、同じ保存先を使う他の送信箱の記録も失わない */
    load?: () => OutboxEntry<Payload>[]
    save?: (entries: OutboxEntry<Payload>[]) => void
    /** 同じ保存先を使う他の送信箱と、同時に送らないようにする */
    exclusive?: <T>(task: () => Promise<T>) => Promise<T>
    /**
     * 他の送信箱が積んだ記録を、代わりに送ってよいか。二度送ると困る記録は false。
     * 作った時点で保存先に残っていた記録は、自分の記録として送る
     */
    isShareable?: (payload: Payload) => boolean
    /**
     * 続けて並ぶ記録のうち、組が違うものは同時に送ってよい。
     * null の記録は、前の記録がすべて届くのを待つ
     */
    laneOf?: (payload: Payload) => string | null
    /** 今は送れない（オフライン）。resume() で再開する */
    isOffline?: () => boolean
    wait?: (ms: number) => Promise<void>
}

// 送り直すまでの間。最後の値を繰り返す
export const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 15000]
const PARALLEL_LANES = 3

export function createOutbox<Payload>({
    send,
    isRetryable,
    onDrop,
    onDrain,
    load,
    save,
    exclusive = (task) => task(),
    isShareable = () => true,
    laneOf,
    isOffline = () => false,
    wait = (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
}: OutboxOptions<Payload>) {
    const queue: OutboxEntry<Payload>[] = load?.() ?? []
    const ownIds = new Set(queue.map((entry) => entry.id))
    const results = new Map<string, unknown>()
    const outcomes = new Map<string, Delivery>()
    const waiters = new Map<string, Array<(delivery: Delivery) => void>>()
    const idleWaiters: Array<() => void> = []
    const listeners = new Set<() => void>()
    const sendingIds = new Set<string>()
    let isRunning = false
    let isBackingOff = false
    // 届けたことをまだ onDrain で知らせていない
    let hasUnannounced = false
    // 間を空けている最中に resume されたら、待たずに送り直す
    let wake: (() => void) | null = null

    // 他のタブの書き込みは少し遅れて届くので、届け終えた記録が戻って見えても送り直さない
    const sync = () => {
        if (load && save) queue.splice(0, queue.length, ...load().filter((entry) => !results.has(entry.id)))
    }

    const sendable = () => queue.filter((entry) => ownIds.has(entry.id) || isShareable(entry.payload))

    const update = (change: (entries: OutboxEntry<Payload>[]) => OutboxEntry<Payload>[]) => {
        sync()
        queue.splice(0, queue.length, ...change([...queue]))
        save?.([...queue])
        listeners.forEach((listener) => listener())
    }

    const notify = (id: string, delivery: Delivery) => {
        if (delivery.status !== 'pending') outcomes.set(id, delivery)
        waiters.get(id)?.forEach((resolve) => resolve(delivery))
        waiters.delete(id)
    }

    const notifyPending = () => [...waiters.keys()].forEach((id) => notify(id, { status: 'pending' }))

    const settle = () => {
        idleWaiters.splice(0).forEach((resolve) => resolve())
    }

    const nextGroup = () => {
        const [head, ...rest] = sendable()
        if (!head) return []
        const group = [head]
        const lane = laneOf?.(head.payload)
        if (!lane) return group
        const lanes = new Set([lane])
        for (const entry of rest) {
            const next = laneOf?.(entry.payload)
            if (!next || lanes.has(next) || group.length >= PARALLEL_LANES) break
            lanes.add(next)
            group.push(entry)
        }
        return group
    }

    /** 先頭の組を送る。送り直しが要るものが残ったら true */
    const sendNext = async () => {
        // 順番を待つ間に、他の送信箱が送ったかもしれない
        sync()
        const group = nextGroup()
        if (group.length === 0) return false
        group.forEach((entry) => sendingIds.add(entry.id))
        update((entries) =>
            entries.map((entry) => (sendingIds.has(entry.id) ? { ...entry, attempted: true } : entry)),
        )
        const settled = await Promise.allSettled(
            group.map(async (entry) => send(entry, (id) => results.get(id))),
        )
        sendingIds.clear()
        const done = new Set<string>()
        settled.forEach((outcome, index) => {
            const entry = group[index]
            if (outcome.status === 'fulfilled') {
                results.set(entry.id, outcome.value)
                done.add(entry.id)
                hasUnannounced = true
                notify(entry.id, { status: 'sent', result: outcome.value })
            } else if (!isRetryable(outcome.reason)) {
                results.set(entry.id, null)
                done.add(entry.id)
                onDrop?.(entry, outcome.reason)
                notify(entry.id, { status: 'dropped', error: outcome.reason })
            }
        })
        if (done.size > 0) update((entries) => entries.filter((entry) => !done.has(entry.id)))
        return done.size < group.length
    }

    const run = async () => {
        if (isRunning) return
        isRunning = true
        let attempt = 0
        while (!isOffline()) {
            sync()
            if (sendable().length === 0) break
            if (await exclusive(sendNext)) {
                const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]
                attempt += 1
                isBackingOff = true
                notifyPending()
                await Promise.race([wait(delay), new Promise<void>((resolve) => (wake = resolve))])
                wake = null
                isBackingOff = false
            } else {
                attempt = 0
            }
        }
        isRunning = false
        // 他の送信箱が届けた記録を待っている人にも知らせる
        for (const id of [...waiters.keys()]) {
            if (!queue.some((entry) => entry.id === id)) notify(id, { status: 'sent', result: results.get(id) })
        }
        notifyPending()
        if (sendable().length === 0) {
            settle()
            if (hasUnannounced) {
                hasUnannounced = false
                onDrain?.()
            }
        }
    }

    const resume = () => {
        wake?.()
        void run()
    }

    const idle = (timeoutMs: number) => {
        sync()
        if (sendable().length === 0) return Promise.resolve()
        return Promise.race([
            new Promise<void>((resolve) => idleWaiters.push(resolve)),
            new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
        ])
    }

    const remaining = () => {
        sync()
        return queue.length
    }

    return {
        push(...added: OutboxEntry<Payload>[]) {
            added.forEach((entry) => ownIds.add(entry.id))
            update((entries) => [...entries, ...added])
            void run()
        },
        /** まだ一度も送っていなければ取り下げて true */
        cancel(id: string): boolean {
            sync()
            const index = queue.findIndex((entry) => entry.id === id)
            if (index < 0 || queue[index].attempted || sendingIds.has(id)) return false
            update((entries) => entries.filter((entry) => entry.id !== id))
            notify(id, { status: 'cancelled' })
            // 取り下げたのが待っている先頭なら、次の記録をすぐ送る
            if (index === 0) wake?.()
            if (sendable().length === 0) settle()
            return true
        },
        /** 記録の行き先を待つ。すぐ届けられないときや timeoutMs を過ぎたら pending */
        delivery(id: string, timeoutMs: number): Promise<Delivery> {
            const known = outcomes.get(id)
            if (known) return Promise.resolve(known)
            if (isOffline() || isBackingOff) return Promise.resolve({ status: 'pending' })
            return new Promise((resolve) => {
                const timer = setTimeout(() => resolve({ status: 'pending' }), timeoutMs)
                const done = (delivery: Delivery) => {
                    clearTimeout(timer)
                    resolve(delivery)
                }
                waiters.set(id, [...(waiters.get(id) ?? []), done])
            })
        },
        /** 通信が戻ったとき、待たずに送り直す */
        resume,
        /** 全部届くまで待つ。timeoutMs を過ぎたら待つのをやめる */
        idle,
        /**
         * 端末の記録を消す前に、残っているものをすべて送る。送れずに残った件数を返す。
         * 他の送信箱が積んだ記録は、持ち主が送り終えるのを graceMs 待ってから引き取る
         */
        async flush(timeoutMs: number, graceMs: number): Promise<number> {
            if (isOffline()) return remaining()
            const deadline = Date.now() + timeoutMs
            resume()
            await idle(timeoutMs)
            sync()
            if (queue.length > sendable().length) {
                await wait(graceMs)
                sync()
                queue.forEach((entry) => ownIds.add(entry.id))
                resume()
                await idle(Math.max(0, deadline - Date.now()))
            }
            return remaining()
        },
        /** まだ届いていないものを捨てる（ログアウトで端末の記録を消すとき） */
        clear() {
            update(() => [])
            ;[...waiters.keys()].forEach((id) => notify(id, { status: 'cancelled' }))
            wake?.()
            settle()
        },
        size: () => queue.length,
        subscribe(listener: () => void) {
            listeners.add(listener)
            return () => {
                listeners.delete(listener)
            }
        },
    }
}

export type Outbox<Payload> = ReturnType<typeof createOutbox<Payload>>
