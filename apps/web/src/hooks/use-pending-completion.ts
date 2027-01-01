import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { completionStoreFor } from '~/lib/completion/client-store'
import { isWriting } from '~/lib/completion/state'
import { getWord } from '~/lib/words/api'
import { applyWordDetail, invalidateWordCounts, patchWordDetail } from '~/lib/words/cache'
import { wordKeys } from '~/lib/words/keys'
import type { WordListData } from '~/lib/words/list-cache'
import { isTempWordId } from '~/lib/words/word-keys'

const FIRST_DELAY_MS = 2000
const MAX_DELAY_MS = 15_000
// これ以上 pending なら止める（利用者が再試行できる）
const GIVE_UP_MS = 2 * 60 * 1000
const MAX_PARALLEL = 3

interface Watch {
  since: number
  nextAt: number
  delay: number
}

/**
 * 裏側で補完中の言葉（切断や再試行で引き継いだもの）の完了を拾う。
 * 一覧を丸ごと取り直さず、pending の言葉だけを間隔を延ばしながら確かめる。
 * 画面全体で1か所だけに置く。
 */
export function usePendingCompletion(wordSetId: string | null | undefined) {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!wordSetId) return
    const store = completionStoreFor(queryClient)
    const watches = new Map<string, Watch>()
    let timer: ReturnType<typeof setTimeout> | undefined
    let isRunning = false
    let isStopped = false

    const pendingIds = () => {
      const ids = new Set<string>()
      const lists = queryClient.getQueriesData<WordListData>({ queryKey: wordKeys.lists(wordSetId) })
      for (const [, data] of lists) {
        for (const item of data?.pages.flatMap((page) => page.items) ?? []) {
          if (item.completionStatus === 'pending' && !isTempWordId(item.id)) ids.add(item.id)
        }
      }
      return [...ids].filter((id) => {
        // 読んでいる最中のものと、詳細を開いて確かめているものは任せる
        const detail = queryClient.getQueryCache().find({ queryKey: wordKeys.single(id) })
        if (isWriting(store.get(id)) || (detail?.getObserversCount() ?? 0) > 0) return false
        const watch = watches.get(id)
        return !watch || Date.now() - watch.since < GIVE_UP_MS
      })
    }

    const watchOf = (id: string) => {
      let watch = watches.get(id)
      if (!watch) {
        watch = { since: Date.now(), nextAt: Date.now() + FIRST_DELAY_MS, delay: FIRST_DELAY_MS }
        watches.set(id, watch)
      }
      return watch
    }

    const check = async (id: string) => {
      const watch = watchOf(id)
      watch.delay = Math.min(watch.delay * 1.5, MAX_DELAY_MS)
      watch.nextAt = Date.now() + watch.delay
      const response = await getWord(wordSetId, id).catch(() => null)
      const word = response?.data
      if (isStopped || !word || word.completionStatus === 'pending') return
      watches.delete(id)
      patchWordDetail(queryClient, id, word)
      applyWordDetail(queryClient, wordSetId, word)
      invalidateWordCounts(queryClient, wordSetId)
    }

    const schedule = () => {
      if (timer !== undefined || isRunning || isStopped) return
      const ids = pendingIds()
      if (ids.length === 0) return
      const nextAt = Math.min(...ids.map((id) => watchOf(id).nextAt))
      timer = setTimeout(run, Math.max(nextAt - Date.now(), 250))
    }

    const run = async () => {
      timer = undefined
      // 見ていない間は問い合わせない
      if (document.visibilityState === 'hidden') return
      isRunning = true
      const due = pendingIds().filter((id) => watchOf(id).nextAt <= Date.now())
      await Promise.all(due.slice(0, MAX_PARALLEL).map(check))
      isRunning = false
      schedule()
    }

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' || event.type === 'added') schedule()
    })
    document.addEventListener('visibilitychange', schedule)
    schedule()

    return () => {
      isStopped = true
      clearTimeout(timer)
      unsubscribe()
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [queryClient, wordSetId])
}
