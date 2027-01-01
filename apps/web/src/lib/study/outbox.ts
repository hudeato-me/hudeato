// 学習の記録を、画面を待たせずに順番どおり届ける送信箱。
// 届かなかったものは間を空けて送り直し、取り消せるうちはなかったことにもできる。
// 通信と保存先は呼び出し側から受け取るので、単体で試せる。

export interface OutboxEntry<Payload> {
    id: string
    payload: Payload
}

export interface OutboxOptions<Payload> {
    /** 1件送る。返した値は、後続の記録が result() で読める */
    send: (entry: OutboxEntry<Payload>, result: (id: string) => unknown) => Promise<unknown>
    /** 送り直せば届く失敗か。false なら捨てて次へ進む */
    isRetryable: (error: unknown) => boolean
    /** 捨てるときに知らせる */
    onDrop?: (entry: OutboxEntry<Payload>, error: unknown) => void
    /** すべて届け終えた */
    onDrain?: () => void
    load?: () => OutboxEntry<Payload>[]
    save?: (entries: OutboxEntry<Payload>[]) => void
    /** 今は送れない（オフライン）。resume() で再開する */
    isOffline?: () => boolean
    wait?: (ms: number) => Promise<void>
}

// 送り直すまでの間。最後の値を繰り返す
export const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 15000]

export function createOutbox<Payload>({
    send,
    isRetryable,
    onDrop,
    onDrain,
    load,
    save,
    isOffline = () => false,
    wait = (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
}: OutboxOptions<Payload>) {
    const queue: OutboxEntry<Payload>[] = load?.() ?? []
    const results = new Map<string, unknown>()
    const idleWaiters: Array<() => void> = []
    const listeners = new Set<() => void>()
    let sendingId: string | null = null
    let isRunning = false
    // 間を空けている最中に resume されたら、待たずに送り直す
    let wake: (() => void) | null = null

    const persist = () => {
        save?.([...queue])
        listeners.forEach((listener) => listener())
    }

    const settle = () => {
        idleWaiters.splice(0).forEach((resolve) => resolve())
    }

    const run = async () => {
        if (isRunning) return
        isRunning = true
        let attempt = 0
        let delivered = false
        while (queue.length > 0 && !isOffline()) {
            const entry = queue[0]
            sendingId = entry.id
            try {
                results.set(entry.id, await send(entry, (id) => results.get(id)))
                delivered = true
            } catch (error) {
                if (isRetryable(error)) {
                    // 送り直しを待つ間は、まだ送っていない扱いに戻す（取り消せる）
                    sendingId = null
                    const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]
                    attempt += 1
                    await Promise.race([wait(delay), new Promise<void>((resolve) => (wake = resolve))])
                    wake = null
                    continue
                }
                onDrop?.(entry, error)
            }
            sendingId = null
            attempt = 0
            const index = queue.indexOf(entry)
            if (index >= 0) queue.splice(index, 1)
            persist()
        }
        isRunning = false
        if (queue.length === 0) {
            settle()
            if (delivered) onDrain?.()
        }
    }

    return {
        push(entry: OutboxEntry<Payload>) {
            queue.push(entry)
            persist()
            void run()
        },
        /** まだ送っていなければ取り下げて true */
        cancel(id: string): boolean {
            const index = queue.findIndex((entry) => entry.id === id)
            if (index < 0 || sendingId === id) return false
            queue.splice(index, 1)
            persist()
            // 取り下げたのが待っている先頭なら、次の記録をすぐ送る
            if (index === 0) wake?.()
            if (queue.length === 0) settle()
            return true
        },
        /** 通信が戻ったとき、待たずに送り直す */
        resume() {
            wake?.()
            void run()
        },
        /** 全部届くまで待つ。timeoutMs を過ぎたら待つのをやめる */
        idle(timeoutMs: number): Promise<void> {
            if (queue.length === 0) return Promise.resolve()
            return Promise.race([
                new Promise<void>((resolve) => idleWaiters.push(resolve)),
                new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
            ])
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
