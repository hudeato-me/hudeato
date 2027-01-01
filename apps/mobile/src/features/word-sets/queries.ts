import { LimitExceededErrorSchema, type WordSetCreateRequest } from '@hudeato/schema'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferResponseType } from 'hono/client'
import { client, errorBody, parseResponse } from '~/lib/api-client'

export type WordSet = InferResponseType<typeof client.api.v1.sets.$get, 200>[number]

export const wordSetKeys = { all: ['word-sets'] as const }

export function useWordSetsQuery() {
  return useQuery({
    queryKey: wordSetKeys.all,
    queryFn: () => parseResponse(client.api.v1.sets.$get()),
  })
}

export function useCreateWordSet() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (json: WordSetCreateRequest) =>
      parseResponse(client.api.v1.sets.$post({ json })),
    // 呼び出し側が作ったセットをすぐ選べるように、一覧を取り直してから完了にする
    onSuccess: () => queryClient.invalidateQueries({ queryKey: wordSetKeys.all }),
  })
}

export function createWordSetErrorMessage(error: unknown): string {
  const limit = LimitExceededErrorSchema.safeParse(errorBody(error))
  if (limit.success) return `今のプランで作れるセットは${limit.data.max}個までです`
  return 'セットを作れませんでした。通信環境を確認して、もう一度お試しください'
}
