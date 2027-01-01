import { useQueryClient } from '@tanstack/react-query'
import { useRouter, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { useToast } from '~/components/ui/toast'
import type { WordSearch } from '~/hooks/use-word-detail'
import { useWord, wordSetsQuery } from '~/hooks/use-words'
import { ApiError } from '~/lib/api-error'
import { useContentContext } from '~/lib/content-context'
import { useHiddenWords } from '~/lib/words/hidden'
import { wordKeys, wordSetKeys } from '~/lib/words/keys'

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
  const router = useRouter()
  const queryClient = useQueryClient()
  const urlSetId = useRouterState({ select: (state) => (state.location.search as WordSearch).set })
  const appliedRef = useRef<string | null>(null)
  // 言葉のセットに切り替わり終えたか。切り替えを頼んだ直後に同じ判定が重ねて走っても
  // （開発時の effect の二度実行）、利用者が離れたと取り違えない
  const arrivedRef = useRef(false)

  useEffect(() => {
    if (!wordId || !urlSetId || isWordSetsLoading) {
      appliedRef.current = null
      return
    }
    const key = `${urlSetId}:${wordId}`
    if (appliedRef.current !== key) {
      appliedRef.current = key
      arrivedRef.current = false
      // 外のリンクから来た言葉は、端末に残した一覧より新しいことがある（拡張機能で集めた直後など）
      if (!router.state.location.state.wordPanelPushed) {
        void queryClient.invalidateQueries({ queryKey: wordKeys.bySet(urlSetId) }, { cancelRefetch: false })
        void queryClient.invalidateQueries({ queryKey: wordSetKeys.all }, { cancelRefetch: false })
      }
    } else if (arrivedRef.current) {
      // 開いたあとでセットを切り替えたら、前のセットの詳細は閉じる
      if (urlSetId !== selectedWordSetId) closeWord()
      return
    }
    if (urlSetId === selectedWordSetId) {
      arrivedRef.current = true
      // 先頭のセットが既定で選ばれているだけだと、取り直した並びで選択が移ってしまうので固定する
      selectWordSet(urlSetId)
      return
    }
    if (wordSets.some((set) => set.id === urlSetId)) {
      selectWordSet(urlSetId)
    } else {
      // ほかの場所で作ったばかりのセットかもしれないので、取り直してから判断する。
      // この時点ではセット一覧の購読がまだのことがあるので、無効化ではなく直接取りに行く
      void queryClient.fetchQuery({ ...wordSetsQuery, staleTime: 0 }).then(
        (sets) => {
          if (appliedRef.current !== key) return
          if (sets.some((set) => set.id === urlSetId)) {
            selectWordSet(urlSetId)
            return
          }
          toast.show({ id: MISSING_TOAST_ID, message: 'この言葉は見つかりませんでした' })
          closeWord()
        },
        // 取れなければ判断しない。セット一覧の失敗は画面の側が知らせる
        () => {},
      )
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
