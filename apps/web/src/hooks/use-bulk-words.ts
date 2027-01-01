import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { useToast } from '~/components/ui/toast'
import { isNotRecorded, LATER_NOTE, useMastered, type MasteredTarget } from '~/hooks/use-mastered'
import { useStudyRecorder } from '~/hooks/use-study'
import { readJson } from '~/lib/api-error'
import { client } from '~/lib/api-client'
import { haptic } from '~/lib/haptic'
import type { Delivery } from '~/lib/study/outbox'
import { invalidateWordCounts, removeWordFromCache } from '~/lib/words/cache'
import { scheduleGroupDeletion } from '~/lib/words/deletions'
import { runPool } from '~/lib/words/pool'
import { isTempWordId } from '~/lib/words/word-keys'

// まとめて記録するときに、返事を待つ上限。届けられないと分かれば、これより早く終わる
const BULK_WAIT_MS = 60_000

export interface BulkProgress {
  label: string
  finished: number
  total: number
}

const requestDelete = async (setId: string, wordId: string) =>
  readJson<unknown>(
    await client.api.v1.sets[':setId'].words[':wordId'].$delete(
      { param: { setId, wordId } },
      // 画面を閉じる直前に送っても届くようにする
      { init: { keepalive: true } },
    ),
  )

/** 選んだ言葉への一括の操作。API は1件ずつなので、同時数を抑えて送り、結果をまとめて伝える */
export function useBulkWords(setId: string) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const mastered = useMastered(setId)
  const recorder = useStudyRecorder()
  const [progress, setProgress] = useState<BulkProgress | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const cancel = useCallback(() => abortRef.current?.abort(), [])

  const markAll = useCallback(
    async (words: MasteredTarget[]) => {
      const targets = words.filter((word) => !isTempWordId(word.id))
      if (targets.length === 0 || abortRef.current) return
      const controller = new AbortController()
      abortRef.current = controller
      setProgress({ label: '覚えたにしています', finished: 0, total: targets.length })

      const marks = mastered.record(
        targets.map((word) => word.id),
        true,
        BULK_WAIT_MS,
      )
      // 中止したら、まだ送っていないぶんを取り下げる
      controller.signal.addEventListener('abort', () => marks.forEach((mark) => recorder.cancel(mark.entryId)))
      let finished = 0
      const results = await Promise.all(
        marks.map(async (mark) => {
          const delivery = await mark.delivery
          finished += 1
          setProgress((current) => current && { ...current, finished })
          return { mark, delivery }
        }),
      )

      abortRef.current = null
      setProgress(null)
      mastered.settle()

      const recorded = results.filter(
        ({ delivery }) =>
          delivery.status === 'pending' || (delivery.status === 'sent' && !isNotRecorded(delivery)),
      )
      const count = (match: (delivery: Delivery) => boolean) =>
        results.filter(({ delivery }) => match(delivery)).length
      const withoutMeaning = count(isNotRecorded)
      const failed = count((delivery) => delivery.status === 'dropped')
      const skipped = count((delivery) => delivery.status === 'cancelled')
      const notes = [
        recorded.some(({ delivery }) => delivery.status === 'pending') && LATER_NOTE,
        withoutMeaning > 0 && `意味が無い${withoutMeaning}語は除きました`,
        failed > 0 && `${failed}語は記録できませんでした`,
        skipped > 0 && `${skipped}語は中止しました`,
      ].filter(Boolean)
      haptic(failed > 0 ? 'error' : 'success')
      toast.show({
        id: 'bulk',
        tone: failed > 0 ? 'danger' : 'neutral',
        message: [`${recorded.length}語を覚えました`, ...notes].join('。'),
        action:
          recorded.length > 0
            ? {
                label: '取り消す',
                onAction: () => {
                  void Promise.all(recorded.map(({ mark }) => mastered.undo(mark, BULK_WAIT_MS))).then(
                    (undone) => {
                      mastered.settle()
                      const remaining = undone.filter((delivery) => delivery.status === 'dropped').length
                      if (remaining > 0) {
                        toast.show({ tone: 'danger', message: `${remaining}語は元に戻せませんでした` })
                      }
                    },
                  )
                },
              }
            : undefined,
      })
    },
    [mastered, recorder, toast],
  )

  const deleteAll = useCallback(
    (words: MasteredTarget[]) => {
      const ids = words.map((word) => word.id).filter((id) => !isTempWordId(id))
      if (ids.length === 0) return
      const deletion = scheduleGroupDeletion(ids, async () => {
        const result = await runPool(ids, async (id) => {
          await requestDelete(setId, id)
          removeWordFromCache(queryClient, setId, id)
        })
        invalidateWordCounts(queryClient, setId)
        if (result.failed.length > 0) {
          toast.show({
            tone: 'danger',
            message: `${result.failed.length}語を削除できませんでした。一覧に戻しました`,
          })
        }
      })
      toast.show({
        // 続けて消しても、前の「取り消す」が残るようにする
        id: `bulk-delete:${ids[0]}`,
        message: `${ids.length}語を削除しました`,
        action: { label: '取り消す', onAction: () => void deletion.undo() },
        onClose: () => void deletion.commit(),
      })
    },
    [queryClient, setId, toast],
  )

  return { progress, markAll, deleteAll, cancel }
}
