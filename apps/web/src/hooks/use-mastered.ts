import type { CardSwipeResponse, CardUndoResponse } from '@hudeato/schema'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { useToast } from '~/components/ui/toast'
import { readJson } from '~/lib/api-error'
import { client } from '~/lib/api-client'
import { findCachedWord, invalidateWordCounts, patchWord, patchWordDetail } from '~/lib/words/cache'
import { wordKeys } from '~/lib/words/keys'
import type { WordDetailResponse } from '~/types'

const cards = client.api.v1.cards[':setId']

/** 詳細から「覚えた」を付け外しする。単語帳の判定と同じ記録を残す */
export function useMastered(wordSetId: string, wordId: string) {
  const queryClient = useQueryClient()
  const toast = useToast()
  // 付けたばかりなら、外すときは記録ごと取り消して元の状態に戻す
  const undoRef = useRef<string[] | null>(null)

  const apply = (isMastered: boolean) => {
    patchWord(queryClient, wordSetId, wordId, { isMastered })
    patchWordDetail(queryClient, wordId, { isMastered })
  }

  const mutation = useMutation({
    mutationFn: async (next: boolean) => {
      const reviewLogIds = undoRef.current
      undoRef.current = null
      if (!next && reviewLogIds?.length) {
        const res = await cards.undo.$post({ param: { setId: wordSetId }, json: { reviewLogIds } })
        // 後から別の学習をしていて取り消せないときは、下の「まだ知らない」にする
        if (res.status !== 409) return (await readJson<CardUndoResponse>(res)).isMastered
      }
      const result = await readJson<CardSwipeResponse>(
        await cards.swipe.$post({ param: { setId: wordSetId }, json: { wordId, remembered: next } }),
      )
      if (next) undoRef.current = result.reviewLogIds
      return result.isMastered
    },
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: wordKeys.single(wordId) })
      const detail = queryClient.getQueryData<WordDetailResponse>(wordKeys.single(wordId))
      const before =
        detail?.data?.isMastered ?? findCachedWord(queryClient, wordSetId, wordId)?.isMastered ?? false
      apply(next)
      return { before }
    },
    onSuccess: (isMastered) => {
      apply(isMastered)
      invalidateWordCounts(queryClient, wordSetId)
      void queryClient.invalidateQueries({ queryKey: wordKeys.single(wordId) })
    },
    onError: (_, __, context) => {
      if (context) apply(context.before)
      toast.show({ tone: 'danger', message: '「覚えた」を記録できませんでした' })
    },
  })

  return { toggle: mutation.mutate, isSaving: mutation.isPending }
}
