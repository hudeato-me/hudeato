import { useQuery } from '@tanstack/react-query'
import { client, parseResponse } from '~/lib/api-client'
import { FAIL_FAST } from '~/lib/fail-fast'

// セットの言葉（文字と習得の有無だけ）。['words', setId] 配下に置き、
// 言葉を集めたり消したりしたときの取り直しに含める
export function useWordTexts(setId: string | undefined) {
  return useQuery({
    ...FAIL_FAST,
    queryKey: ['words', setId ?? '', 'texts'],
    queryFn: async () => {
      const response = await parseResponse(
        client.api.v1.sets[':setId'].words.texts.$get({ param: { setId: setId! } }),
      )
      return response.items
    },
    enabled: !!setId,
  })
}

// 今日の復習の数。ホームと学習で同じ値を出すために、どちらもここから読む
export function useStudySummary(setId: string | undefined) {
  return useQuery({
    ...FAIL_FAST,
    queryKey: ['words', setId ?? '', 'study-summary'],
    queryFn: () =>
      parseResponse(client.api.v1.study[':setId'].summary.$get({ param: { setId: setId! } })),
    enabled: !!setId,
  })
}
