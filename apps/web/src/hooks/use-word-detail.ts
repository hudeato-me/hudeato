import { useRouter, useRouterState } from '@tanstack/react-router'
import { useCallback } from 'react'
import { useContentContext } from '~/lib/content-context'
import { surfaceStack } from '~/lib/surface-history'

/** 詳細を開いている間の URL の検索パラメータ（どの画面でも ?word=&set= で表す） */
export interface WordSearch {
  word?: string
  set?: string
}

export const parseWordSearch = (search: Record<string, unknown>): WordSearch => ({
  ...(typeof search.word === 'string' && search.word ? { word: search.word } : {}),
  ...(typeof search.set === 'string' && search.set ? { set: search.set } : {}),
})

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** この画面の中で詳細を開いて積んだ項目（閉じるときは「戻る」でよい） */
    wordPanelPushed?: boolean
  }
}

let isGoingBack = false

// 移り終える前に重ねて閉じても、戻るのは1回（2回戻ると前の画面まで抜けてしまう）
const goBackOnce = (history: { back: () => void }, then?: () => void) => {
  if (then) window.addEventListener('popstate', () => then(), { once: true })
  if (isGoingBack) return
  isGoingBack = true
  window.addEventListener('popstate', () => (isGoingBack = false), { once: true })
  history.back()
}

/**
 * 言葉の詳細の開閉。URL が状態なので、「戻る」で閉じ、リンクで共有・再読み込みできる。
 * 開いている面（パレットなど）があれば、閉じ終えてから移る。
 */
export function useWordDetail() {
  const router = useRouter()
  const { selectedWordSetId } = useContentContext()
  const search = useRouterState({ select: (state) => state.location.search as WordSearch })
  const wordId = search.word ?? null
  const wordSetId = search.set ?? selectedWordSetId

  const openWord = useCallback(
    (nextWordId: string, options?: { setId?: string }) => {
      const setId = options?.setId ?? selectedWordSetId ?? undefined
      surfaceStack().afterAllClosed(() => {
        const { search: current, state } = router.state.location
        const isOpen = !!(current as WordSearch).word
        void router.navigate({
          to: '.',
          search: (previous: Record<string, unknown>) => ({ ...previous, word: nextWordId, set: setId }),
          // 開いたまま別の言葉に移るときは、履歴を増やさない
          replace: isOpen,
          resetScroll: false,
          state: (previous) => ({
            ...previous,
            wordPanelPushed: isOpen ? state.wordPanelPushed : true,
          }),
        })
      })
    },
    [router, selectedWordSetId],
  )

  const leaveWord = useCallback(
    (then?: () => void) => {
      surfaceStack().afterAllClosed(() => {
        const { search: current, state } = router.state.location
        if (!(current as WordSearch).word) return then?.()
        if (state.wordPanelPushed) return goBackOnce(router.history, then)
        // 直接開いた URL には戻り先が無いので、詳細だけを外す
        void router
          .navigate({
            to: '.',
            search: (previous: Record<string, unknown>) => ({
              ...previous,
              word: undefined,
              set: undefined,
            }),
            replace: true,
            resetScroll: false,
          })
          .then(then)
      })
    },
    [router],
  )
  // onClick にそのまま渡せるよう、引数を受けない
  const closeWord = useCallback(() => leaveWord(), [leaveWord])

  /** closeWordThen は、閉じ終えてから次の面を開くときに使う */
  return { wordId, wordSetId, openWord, closeWord, closeWordThen: leaveWord }
}
