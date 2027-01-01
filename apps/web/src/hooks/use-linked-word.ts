import { useRouterState } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { useToast } from '~/components/ui/toast'
import type { WordSearch } from '~/hooks/use-word-detail'
import { useWord } from '~/hooks/use-words'
import { ApiError } from '~/lib/api-error'
import { useContentContext } from '~/lib/content-context'
import { useHiddenWords } from '~/lib/words/hidden'

const MISSING_TOAST_ID = 'missing-word'

/**
 * URL で指された言葉（/list?set=&word=。拡張機能や共有したリンクから開く）を受ける。
 * 別のセットの言葉ならセットを切り替え、無ければ一覧を出して静かに知らせる
 */
export function useLinkedWord({
  wordId,
  wordSetId,
  closeWord,
}: {
  wordId: string | null
  wordSetId: string | null
  closeWord: () => void
}) {
  const { selectedWordSetId, wordSets, isWordSetsLoading, selectWordSet } = useContentContext()
  const toast = useToast()
  const urlSetId = useRouterState({ select: (state) => (state.location.search as WordSearch).set })
  const appliedRef = useRef<string | null>(null)

  useEffect(() => {
    if (!wordId || !urlSetId || isWordSetsLoading) {
      appliedRef.current = null
      return
    }
    const key = `${urlSetId}:${wordId}`
    if (appliedRef.current === key) {
      // 開いたあとでセットを切り替えたら、前のセットの詳細は閉じる
      if (urlSetId !== selectedWordSetId) closeWord()
      return
    }
    appliedRef.current = key
    if (urlSetId === selectedWordSetId) return
    if (wordSets.some((set) => set.id === urlSetId)) {
      selectWordSet(urlSetId)
    } else {
      toast.show({ id: MISSING_TOAST_ID, message: 'この言葉は見つかりませんでした' })
      closeWord()
    }
    // 開いた言葉かセットが変わったときだけ判定する
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wordId, urlSetId, isWordSetsLoading, selectedWordSetId])

  const detail = useWord(wordSetId ?? '', wordId ?? '', !!wordId && !isWordSetsLoading)
  const hiddenIds = useHiddenWords()
  // 一度見えた言葉が消えたのは、この場で削除した場合。そのときは何も言わない
  const loadedRef = useRef(new Set<string>())
  if (wordId && detail.data && !detail.isPlaceholderData) loadedRef.current.add(wordId)

  const isMissing = detail.error instanceof ApiError && detail.error.status === 404
  useEffect(() => {
    if (!wordId || !isMissing || hiddenIds.has(wordId) || loadedRef.current.has(wordId)) return
    toast.show({ id: MISSING_TOAST_ID, message: 'この言葉は見つかりませんでした。削除されたかもしれません' })
    closeWord()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMissing, wordId])
}
