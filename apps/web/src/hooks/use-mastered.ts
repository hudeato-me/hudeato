import type { CardSwipeResponse, CardUndoResponse } from '@hudeato/schema'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import { useToast } from '~/components/ui/toast'
import { useStudyRecorder } from '~/hooks/use-study'
import type { Delivery } from '~/lib/study/outbox'
import { invalidateWordCounts, patchWord, patchWordDetail } from '~/lib/words/cache'
import { wordKeys } from '~/lib/words/keys'
import { isTempWordId } from '~/lib/words/word-keys'

// 返事を待つ上限。これを過ぎたら「あとで記録する」と伝える
const DELIVERY_WAIT_MS = 4000
export const LATER_NOTE = 'あとで記録します'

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

/** 記録1件ぶん。undo に渡すと元に戻る */
export interface Mark {
  entryId: string
  wordId: string
  remembered: boolean
  delivery: Promise<Delivery>
}

/** 届いたのに何も記録できなかった（意味がまだ無い言葉） */
export const isNotRecorded = (delivery: Delivery) =>
  delivery.status === 'sent' &&
  (delivery.result as CardSwipeResponse | undefined)?.reviewLogIds.length === 0

/** 言葉1つの「覚えた」を切り替える操作と、まとめて使うための素の操作 */
export function useMastered(setId: string) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const recorder = useStudyRecorder()

  /**
   * 「覚えた」は単語帳で右へ払うのと同じ記録にする（次の復習の日もそこから決まる）。
   * 送信箱に積むので、オフラインでも失わない
   */
  const record = useCallback(
    (wordIds: string[], remembered: boolean, waitMs = DELIVERY_WAIT_MS): Mark[] => {
      const entryIds = recorder.recordAll(
        wordIds.map((wordId) => ({ kind: 'swipe', setId, body: { wordId, remembered } })),
      )
      return wordIds.map((wordId, index) => {
        const entryId = entryIds[index]
        const delivery = recorder.delivery(entryId, waitMs).then((result) => {
          // まだ届いていないうちは、押したとおりに見せておく
          const isMastered =
            result.status === 'sent'
              ? (result.result as CardSwipeResponse | undefined)?.isMastered
              : result.status === 'pending'
                ? remembered
                : !remembered
          if (isMastered !== undefined) showMastered(queryClient, setId, wordId, isMastered)
          return result
        })
        showMastered(queryClient, setId, wordId, remembered)
        return { entryId, wordId, remembered, delivery }
      })
    },
    [queryClient, recorder, setId],
  )

  const undo = useCallback(
    async ({ entryId, wordId, remembered }: Mark, waitMs = DELIVERY_WAIT_MS): Promise<Delivery> => {
      showMastered(queryClient, setId, wordId, !remembered)
      // まだ送っていなければ、取り下げるだけで済む
      if (recorder.cancel(entryId)) return { status: 'cancelled' }
      const delivery = await recorder.delivery(
        recorder.record({ kind: 'undo', setId, swipe: { wordId, remembered }, swipeEntryId: entryId }),
        waitMs,
      )
      if (delivery.status === 'dropped') showMastered(queryClient, setId, wordId, remembered)
      const undone = delivery.status === 'sent' ? (delivery.result as CardUndoResponse | null) : null
      if (undone) showMastered(queryClient, setId, undone.wordId, undone.isMastered)
      return delivery
    },
    [queryClient, recorder, setId],
  )

  const settle = useCallback(() => markStale(queryClient, setId), [queryClient, setId])

  /** すぐ画面に反映してから記録し、「取り消す」を出す */
  const toggle = useCallback(
    async (word: MasteredTarget, remembered: boolean) => {
      if (isTempWordId(word.id)) return
      const toastId = `mastered:${word.id}`
      // 取りに行っている途中の古い詳細で、上書きさせない
      await queryClient.cancelQueries({ queryKey: wordKeys.single(word.id) })
      const [mark] = record([word.id], remembered)
      const delivery = await mark.delivery
      settle()
      if (delivery.status === 'dropped') {
        toast.show({ id: toastId, tone: 'danger', message: `「${word.text}」を記録できませんでした` })
        return
      }
      if (isNotRecorded(delivery)) {
        toast.show({ id: toastId, message: '意味がまだ無いので、覚えたにできません' })
        return
      }
      const done = remembered ? `「${word.text}」を覚えました` : `「${word.text}」を未習得に戻しました`
      toast.show({
        id: toastId,
        // 画面は押したとおりになっているので、まだ届いていないことだけを短く伝える
        message: delivery.status === 'pending' ? `「${word.text}」は、${LATER_NOTE}` : done,
        action: {
          label: '取り消す',
          onAction: () => {
            void undo(mark).then((undone) => {
              settle()
              if (undone.status === 'dropped') {
                toast.show({ tone: 'danger', message: `「${word.text}」を元に戻せませんでした` })
              }
            })
          },
        },
      })
    },
    [queryClient, record, settle, toast, undo],
  )

  return useMemo(() => ({ toggle, record, undo, settle }), [toggle, record, undo, settle])
}
