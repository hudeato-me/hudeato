import { useQuery } from '@tanstack/react-query'
import { client, parseResponse } from '~/lib/api-client'
import { FAIL_FAST } from '~/lib/fail-fast'

// 言葉1件の中身。クイズの解説・単語帳・眺めるで同じものを読む
export const wordPeekKey = (setId: string, wordId: string) => ['word-peek', setId, wordId] as const

export function useWordPeek(setId: string, wordId: string | null) {
  return useQuery({
    ...FAIL_FAST,
    queryKey: wordPeekKey(setId, wordId ?? ''),
    queryFn: () =>
      parseResponse(
        client.api.v1.quiz[':setId'][':wordId'].explain.$get({
          param: { setId, wordId: wordId! },
        }),
      ),
    enabled: wordId !== null,
  })
}
