import type { LimitExceededError } from '@hudeato/schema'

/** API が返した失敗。status で分岐し、402 は limit を見る */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** プランの上限（402）のときだけ入る */
    readonly limit: LimitExceededError | null = null,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

// API の 429 の本文は英語なので、そのまま画面に出さない
export const RATE_LIMITED_MESSAGE = '操作が続いたため、一時的に止めています。少し待ってからお試しください'

/** 失敗した応答を ApiError にする */
export async function toApiError(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null
  // 検証の部品（zod）は重いので、上限の応答が来たときに読む
  const limit =
    res.status === 402
      ? (await import('@hudeato/schema')).LimitExceededErrorSchema.safeParse(body)
      : null
  const message =
    res.status === 429
      ? RATE_LIMITED_MESSAGE
      : typeof body?.error === 'string'
        ? body.error
        : `API Error: ${res.status}`
  return new ApiError(res.status, message, limit?.success ? limit.data : null)
}

/** 成功なら JSON を返し、失敗なら ApiError を投げる */
export async function readJson<T>(res: Response): Promise<T> {
  if (!res.ok) throw await toApiError(res)
  return (await res.json()) as T
}

/** 上限に達したための失敗なら、その内容 */
export const limitOf = (error: unknown): LimitExceededError | null =>
  error instanceof ApiError ? error.limit : null
