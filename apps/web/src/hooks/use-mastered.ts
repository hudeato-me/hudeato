import type { CardSwipeResponse, CardUndoResponse } from '@hudeato/schema'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import { useToast } from '~/components/ui/toast'
import { readJson } from '~/lib/api-error'
import { client } from '~/lib/api-client'
import { invalidateWordCounts, patchWord, patchWordDetail } from '~/lib/words/cache'
import { wordKeys } from '~/lib/words/keys'
import { isTempWordId } from '~/lib/words/word-keys'

const cards = client.api.v1.cards[':setId']

// 「覚えた」は単語帳で右へ払うのと同じ記録にする（次の復習の日もそこから決まる）
const swipe = async (setId: string, wordId: string, remembered: boolean) =>
  readJson<CardSwipeResponse>(
    await cards.swipe.$post({ param: { setId }, json: { wordId, remembered } }),
  )

const undoSwipe = async (setId: string, reviewLogIds: string[]) =>
  readJson<CardUndoResponse>(await cards.undo.$post({ param: { setId }, json: { reviewLogIds } }))

const showMastered = (queryClient: QueryClient, setId: string, wordId: string, isMastered: boolean) => {
  patchWord(queryClient, setId, wordId, { isMastered })
  patchWordDetail(queryClient, wordId, { isMastered })
}

/**
 * 絞り込んだ一覧や数を、次に見るときに取り直す。
 * いま見ている一覧は並びを変えない（触った行がその場で消えると、目が迷う）
 */
const markStale = (queryClient: QueryClient, setId: string) => {
  void queryClient.invalidateQueries({ queryKey: wordKeys.lists(setId), refetchType: 'none' })
  invalidateWordCounts(queryClient, setId)
}

export interface MasteredTarget {
  id: string
  text: string
}

/** 言葉1つの「覚えた」を切り替える操作と、まとめて使うための素の操作 */
export function useMastered(setId: string) {
  const queryClient = useQueryClient()
  const toast = useToast()

  /** 記録する。返る ids を undo に渡すと元に戻る。空なら意味がまだ無く、記録できていない */
  const record = useCallback(
    async (wordId: string, remembered: boolean) => {
      const response = await swipe(setId, wordId, remembered)
      showMastered(queryClient, setId, wordId, response.isMastered)
      return response.reviewLogIds
    },
    [queryClient, setId],
  )

  const undo = useCallback(
    async (reviewLogIds: string[]) => {
      const response = await undoSwipe(setId, reviewLogIds)
      showMastered(queryClient, setId, response.wordId, response.isMastered)
    },
    [queryClient, setId],
  )

  const settle = useCallback(() => markStale(queryClient, setId), [queryClient, setId])

  /** すぐ画面に反映してから記録し、「取り消す」を出す */
  const toggle = useCallback(
    async (word: MasteredTarget, remembered: boolean) => {
      if (isTempWordId(word.id)) return
      const toastId = `mastered:${word.id}`
      // 取りに行っている途中の古い詳細で、上書きさせない
      await queryClient.cancelQueries({ queryKey: wordKeys.single(word.id) })
      showMastered(queryClient, setId, word.id, remembered)
      try {
        const reviewLogIds = await record(word.id, remembered)
        settle()
        if (reviewLogIds.length === 0) {
          toast.show({ id: toastId, message: '意味がまだ無いので、覚えたにできません' })
          return
        }
        toast.show({
          id: toastId,
          message: remembered ? `「${word.text}」を覚えました` : `「${word.text}」を未習得に戻しました`,
          action: {
            label: '取り消す',
            onAction: () => {
              showMastered(queryClient, setId, word.id, !remembered)
              void undo(reviewLogIds)
                .then(settle)
                .catch(() => {
                  showMastered(queryClient, setId, word.id, remembered)
                  toast.show({ tone: 'danger', message: `「${word.text}」を元に戻せませんでした` })
                })
            },
          },
        })
      } catch {
        showMastered(queryClient, setId, word.id, !remembered)
        toast.show({
          id: toastId,
          tone: 'danger',
          message: `「${word.text}」を記録できませんでした。通信を確認してください`,
        })
      }
    },
    [queryClient, record, setId, settle, toast, undo],
  )

  return useMemo(() => ({ toggle, record, undo, settle }), [toggle, record, undo, settle])
}
