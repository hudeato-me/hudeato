// 画面を待たせずに、積んだ順に1件ずつ届ける送信箱。届かないうちは端末に残し、
// アプリを閉じても、次に開いたときや通信が戻ったときに送る。
import AsyncStorage from '@react-native-async-storage/async-storage'
import { onlineManager } from '@tanstack/react-query'

export type OutboxEntry<Payload> = { id: string; payload: Payload }

type OutboxOptions<Payload> = {
  storageKey: string
  send: (entry: OutboxEntry<Payload>) => Promise<unknown>
  /** 送り直せば届く失敗か。false なら捨てて次へ進む */
  isRetryable: (error: unknown) => boolean
  /** 届いた結果を、後ろで待っている記録に写す */
  onSent?: (
    entry: OutboxEntry<Payload>,
    response: unknown,
    rewrite: (change: (payload: Payload) => Payload) => void,
  ) => void
  /** 捨てるときに知らせる */
  onDrop?: (entry: OutboxEntry<Payload>, error: unknown) => void
  /** すべて届け終えた */
  onDrain?: () => void
}

const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 15000, 30000]

export function createOutbox<Payload>({
  storageKey,
  send,
  isRetryable,
  onSent,
  onDrop,
  onDrain,
}: OutboxOptions<Payload>) {
  let queue: OutboxEntry<Payload>[] = []
  // 一度でも送り出した記録は、サーバーに届いているかもしれないので取り下げない
  const attempted = new Set<string>()
  const listeners = new Set<() => void>()
  const idleWaiters: (() => void)[] = []
  let isLoaded = false
  let isDisposed = false
  let isRunning = false
  // 間を空けている最中に resume されたら、待たずに送り直す
  let wake: (() => void) | null = null

  const persist = () => {
    listeners.forEach((listener) => listener())
    // 読み込む前に書くと、前に残した分を消してしまう
    if (!isLoaded || isDisposed) return
    const write = queue.length
      ? AsyncStorage.setItem(storageKey, JSON.stringify(queue))
      : AsyncStorage.removeItem(storageKey)
    void write.catch(() => {})
  }

  const ready = AsyncStorage.getItem(storageKey)
    .then((stored) => {
      if (stored) queue = [...(JSON.parse(stored) as OutboxEntry<Payload>[]), ...queue]
    })
    .catch(() => {})
    .then(() => {
      isLoaded = true
      persist()
    })

  const run = async () => {
    if (isRunning) return
    isRunning = true
    await ready
    let attempt = 0
    let delivered = false
    while (queue.length > 0 && !isDisposed && onlineManager.isOnline()) {
      const entry = queue[0]!
      attempted.add(entry.id)
      try {
        const response = await send(entry)
        delivered = true
        onSent?.(entry, response, (change) => {
          queue = queue.map((item) => ({ ...item, payload: change(item.payload) }))
        })
      } catch (error) {
        if (isRetryable(error)) {
          const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]
          attempt += 1
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, delay)
            wake = () => {
              clearTimeout(timer)
              resolve()
            }
          })
          wake = null
          continue
        }
        onDrop?.(entry, error)
      }
      attempt = 0
      queue = queue.filter((item) => item.id !== entry.id)
      persist()
    }
    isRunning = false
    if (queue.length === 0) {
      idleWaiters.splice(0).forEach((resolve) => resolve())
      if (delivered && !isDisposed) onDrain?.()
    }
  }

  const resume = () => {
    wake?.()
    void run()
  }
  const unsubscribe = onlineManager.subscribe((isOnline) => {
    if (isOnline) resume()
  })
  resume()

  return {
    ready,
    resume,
    push(entry: OutboxEntry<Payload>) {
      queue = [...queue, entry]
      persist()
      void run()
    },
    /** まだ一度も送っていなければ取り下げて true */
    cancel(id: string) {
      if (attempted.has(id) || !queue.some((item) => item.id === id)) return false
      queue = queue.filter((item) => item.id !== id)
      persist()
      if (queue.length === 0) idleWaiters.splice(0).forEach((resolve) => resolve())
      return true
    },
    /** 全部届くまで待つ。通信できないときや timeoutMs を過ぎたら、待つのをやめる */
    async idle(timeoutMs: number) {
      await ready
      if (queue.length === 0 || !onlineManager.isOnline()) return
      resume()
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, timeoutMs)
        idleWaiters.push(() => {
          clearTimeout(timer)
          resolve()
        })
      })
    },
    size: () => queue.length,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    /** これ以降は送らず、端末にも書かない */
    dispose() {
      isDisposed = true
      wake?.()
      unsubscribe()
      idleWaiters.splice(0).forEach((resolve) => resolve())
    },
  }
}
