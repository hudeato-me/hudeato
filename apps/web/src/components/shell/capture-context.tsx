import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { WordEntryDrawer } from '~/components/WordEntryDrawer'
import { useWordDetail } from '~/hooks/use-word-detail'
import { useIsWordPanelClaimed } from '~/lib/word-panel-slot'
import { findCachedWord } from '~/lib/words/cache'

export interface CaptureApi {
  /** 言葉を集める画面を開く。text を渡すと入力済みの状態で始める */
  openCapture: (options?: { text?: string }) => void
  /** 集めた言葉の詳細を開く（選択中のセットの言葉） */
  openWord: (wordId: string) => void
  /** 集めた言葉の編集画面を開く。詳細のシートから呼ぶと、閉じてから開き、終わると詳細へ戻る */
  editWord: (wordId: string) => void
}

const CaptureContext = createContext<CaptureApi | null>(null)

export function useCapture(): CaptureApi {
  const api = useContext(CaptureContext)
  if (!api) throw new Error('useCapture は CaptureProvider の中で使ってください')
  return api
}

interface Target {
  wordSetId: string | undefined
  wordId: string | null
  text: string
}

export function CaptureProvider({
  wordSetId,
  onMissingSet,
  children,
}: {
  wordSetId: string | null
  /** 集める先のセットが無いとき */
  onMissingSet: () => void
  children: ReactNode
}) {
  const [isOpen, setIsOpen] = useState(false)
  // 開いた時点のセットを保つ（閉じる際の保存先が変わらないように）
  const [target, setTarget] = useState<Target>({ wordSetId: undefined, wordId: null, text: '' })

  const open = useCallback(
    (wordId: string | null, text: string, setId: string | null = wordSetId) => {
      if (!setId) {
        onMissingSet()
        return
      }
      setTarget({ wordSetId: setId, wordId, text })
      setIsOpen(true)
    },
    [wordSetId, onMissingSet],
  )

  const queryClient = useQueryClient()
  const detail = useWordDetail()
  const { openWord, closeWordThen } = detail
  const detailRef = useRef(detail)
  detailRef.current = detail
  // 詳細が2ペインでなくシートなら、その dialog が引き出しより手前に出る
  const isPaneLayout = useIsWordPanelClaimed()
  const returnToRef = useRef<{ wordId: string; setId: string } | null>(null)

  const editWord = useCallback(
    (wordId: string) => {
      const { wordId: detailId, wordSetId: detailSetId } = detailRef.current
      if (detailId !== wordId || !detailSetId || isPaneLayout) {
        open(wordId, '')
        return
      }
      closeWordThen(() => {
        returnToRef.current = { wordId, setId: detailSetId }
        open(wordId, '', detailSetId)
      })
    },
    [open, closeWordThen, isPaneLayout],
  )

  const api = useMemo<CaptureApi>(
    () => ({
      openCapture: (options) => open(null, options?.text?.trim() ?? ''),
      openWord,
      editWord,
    }),
    [open, openWord, editWord],
  )

  const close = useCallback(() => {
    setIsOpen(false)
    setTarget((current) => ({ ...current, wordId: null, text: '' }))
    const returnTo = returnToRef.current
    returnToRef.current = null
    // 編集の中で削除した言葉へは戻らない
    if (returnTo && findCachedWord(queryClient, returnTo.setId, returnTo.wordId)) {
      openWord(returnTo.wordId, { setId: returnTo.setId })
    }
  }, [openWord, queryClient])

  return (
    <CaptureContext.Provider value={api}>
      {children}
      <WordEntryDrawer
        isOpen={isOpen}
        onClose={close}
        wordSetId={target.wordSetId}
        existingWordId={target.wordId}
        initialText={target.text}
      />
    </CaptureContext.Provider>
  )
}
