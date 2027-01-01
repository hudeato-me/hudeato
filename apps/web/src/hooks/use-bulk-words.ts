import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { useToast } from '~/components/ui/toast'
import { useMastered, type MasteredTarget } from '~/hooks/use-mastered'
import { readJson } from '~/lib/api-error'
import { client } from '~/lib/api-client'
import { haptic } from '~/lib/haptic'
import { invalidateWordCounts, removeWordFromCache } from '~/lib/words/cache'
import { scheduleGroupDeletion } from '~/lib/words/deletions'
import { runPool } from '~/lib/words/pool'
import { isTempWordId } from '~/lib/words/word-keys'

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

      const result = await runPool(targets, (word) => mastered.record(word.id, true), {
        signal: controller.signal,
        onProgress: (finished) => setProgress((current) => current && { ...current, finished }),
      })

      abortRef.current = null
      setProgress(null)
      mastered.settle()

      const recorded = result.done.filter((entry) => entry.value.length > 0)
      const withoutMeaning = result.done.length - recorded.length
      const notes = [
        withoutMeaning > 0 && `意味が無い${withoutMeaning}語は除きました`,
        result.failed.length > 0 && `${result.failed.length}語は記録できませんでした`,
        result.skipped.length > 0 && `${result.skipped.length}語は中止しました`,
      ].filter(Boolean)
      haptic(result.failed.length > 0 ? 'error' : 'success')
      toast.show({
        id: 'bulk',
        tone: result.failed.length > 0 ? 'danger' : 'neutral',
        message: [`${recorded.length}語を覚えました`, ...notes].join('。'),
        action:
          recorded.length > 0
            ? {
                label: '取り消す',
                onAction: () => {
                  void runPool(recorded, (entry) => mastered.undo(entry.value)).then((undone) => {
                    mastered.settle()
                    if (undone.failed.length > 0) {
                      toast.show({
                        tone: 'danger',
                        message: `${undone.failed.length}語は元に戻せませんでした`,
                      })
                    }
                  })
                },
              }
            : undefined,
      })
    },
    [mastered, toast],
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
