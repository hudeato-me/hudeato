import { CompletionStreamEventSchema, type CompletionStreamEvent } from '@hudeato/schema'
import { parseSSE } from '@hudeato/shared'

/** SSE の応答から補完のイベントを順に読む。知らない形のイベントは読み飛ばす */
export async function* readCompletionEvents(res: Response): AsyncGenerator<CompletionStreamEvent> {
  if (!res.body) return
  for await (const data of parseSSE(res.body)) {
    const event = CompletionStreamEventSchema.safeParse(data)
    if (event.success) yield event.data
  }
}
