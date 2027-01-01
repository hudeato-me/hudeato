import { ApiError } from '~/lib/api-error'

// まとめて操作するときに、同時に送る数を抑えて1件ずつ進める。
// 回数制限（429）に当たったら全体を少し休ませて、同じものからやり直す

export interface PoolResult<T, R> {
  done: Array<{ item: T; value: R }>
  failed: Array<{ item: T; error: unknown }>
  /** 中止して、送らなかったもの */
  skipped: T[]
}

export interface PoolOptions {
  concurrency?: number
  signal?: AbortSignal
  /** 1件終わるたび。成功と失敗の合計を渡す */
  onProgress?: (finished: number) => void
  /** 回数制限に当たったときに休む長さと、1件あたりの上限 */
  retryDelayMs?: number
  maxRetries?: number
}

export const BULK_CONCURRENCY = 3

const isRateLimited = (error: unknown) => error instanceof ApiError && error.status === 429

export async function runPool<T, R>(
  items: readonly T[],
  worker: (item: T) => Promise<R>,
  {
    concurrency = BULK_CONCURRENCY,
    signal,
    onProgress,
    // 回数の枠は1分の窓なので、合わせて1分強まで待てるようにする
    retryDelayMs = 5000,
    maxRetries = 14,
  }: PoolOptions = {},
): Promise<PoolResult<T, R>> {
  const result: PoolResult<T, R> = { done: [], failed: [], skipped: [] }
  let next = 0
  let resumeAt = 0

  // 休んでいる間も、中止はすぐ効かせる
  const rest = async () => {
    while (!signal?.aborted && Date.now() < resumeAt) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(200, resumeAt - Date.now())))
    }
  }

  const run = async () => {
    while (next < items.length) {
      const item = items[next++]
      for (let attempt = 0; ; attempt++) {
        await rest()
        if (signal?.aborted) {
          result.skipped.push(item)
          break
        }
        try {
          result.done.push({ item, value: await worker(item) })
        } catch (error) {
          if (isRateLimited(error) && attempt < maxRetries) {
            resumeAt = Date.now() + retryDelayMs
            continue
          }
          result.failed.push({ item, error })
        }
        onProgress?.(result.done.length + result.failed.length)
        break
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, run))
  return result
}
