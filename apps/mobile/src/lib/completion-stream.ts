import { CompletionStreamEventSchema, type CompletionStreamEvent } from '@hudeato/schema'
import { parseSSE } from '@hudeato/shared'
import { DetailedError } from './api-client'

/** 補完を SSE で受け取るときに、リクエストへ付けるヘッダー。 */
export const SSE_HEADERS = { Accept: 'text/event-stream' } as const

/**
 * 補完の SSE を1件ずつ返す。失敗した応答は DetailedError を投げる。
 * 途中で読むのをやめれば（break）接続も閉じる。サーバー側の保存は続く。
 *
 * parseResponse には通さないこと（本文を読み切ってしまう）。
 *
 * @example
 * const response = await client.api.v1.sets[':setId'].words.$post(
 *   { param: { setId }, json },
 *   { headers: SSE_HEADERS },
 * )
 * for await (const event of readCompletionEvents(response)) { ... }
 */
export async function* readCompletionEvents(
  response: Pick<Response, 'ok' | 'status' | 'json' | 'body'>,
): AsyncGenerator<CompletionStreamEvent, void, undefined> {
  if (!response.ok) {
    const data: unknown = await response.json().catch(() => undefined)
    throw new DetailedError(`${response.status}`, {
      statusCode: response.status,
      detail: { data },
    })
  }
  if (!response.body) throw new Error('応答を読み取れませんでした')
  for await (const raw of parseSSE(response.body)) {
    yield CompletionStreamEventSchema.parse(raw)
  }
}
