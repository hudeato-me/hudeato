import type {
  WordListFilter,
  WordListResponse,
  WordLookupResponse,
  WordMutationRequest,
  WordRecompleteRequest,
} from '@hudeato/schema'
import { readJson } from '~/lib/api-error'
import { client } from '~/lib/api-client'
import type { WordDetailResponse } from '~/types'

const words = client.api.v1.sets[':setId'].words

// SSE を頼む呼び出し。init を渡すと共通の指定に足される
const streamOptions = (signal: AbortSignal) => ({
  headers: { Accept: 'text/event-stream' },
  init: { signal },
})

export async function listWords(
  setId: string,
  params: { filter: WordListFilter; q: string; cursor?: string | null },
  signal?: AbortSignal,
): Promise<WordListResponse> {
  const res = await words.$get(
    {
      param: { setId },
      query: {
        filter: params.filter,
        ...(params.q ? { q: params.q } : {}),
        ...(params.cursor ? { cursor: params.cursor } : {}),
      },
    },
    { init: { signal } },
  )
  return readJson<WordListResponse>(res)
}

export async function getWord(setId: string, wordId: string): Promise<WordDetailResponse> {
  return readJson<WordDetailResponse>(await words[':wordId'].$get({ param: { setId, wordId } }))
}

export async function lookupWord(setId: string, text: string, signal?: AbortSignal) {
  const res = await words.lookup.$get({ param: { setId }, query: { text } }, { init: { signal } })
  return readJson<WordLookupResponse>(res)
}

export const postWordStream = (
  setId: string,
  json: WordMutationRequest,
  signal: AbortSignal,
): Promise<Response> => words.$post({ param: { setId }, json }, streamOptions(signal))

export const postCompleteStream = (
  setId: string,
  wordId: string,
  json: WordRecompleteRequest,
  signal: AbortSignal,
): Promise<Response> =>
  words[':wordId'].complete.$post({ param: { setId, wordId }, json }, streamOptions(signal))
