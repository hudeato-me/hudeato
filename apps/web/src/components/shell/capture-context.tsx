import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { WordEntryDrawer } from '~/components/WordEntryDrawer'

export interface CaptureApi {
  /** 言葉を集める画面を開く。text を渡すと入力済みの状態で始める */
  openCapture: (options?: { text?: string }) => void
  /** 集めた言葉を開く（選択中のセットの言葉） */
  openWord: (wordId: string) => void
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
    (wordId: string | null, text: string) => {
      if (!wordSetId) {
        onMissingSet()
        return
      }
      setTarget({ wordSetId, wordId, text })
      setIsOpen(true)
    },
    [wordSetId, onMissingSet],
  )

  const api = useMemo<CaptureApi>(
    () => ({
      openCapture: (options) => open(null, options?.text?.trim() ?? ''),
      openWord: (wordId) => open(wordId, ''),
    }),
    [open],
  )

  const close = useCallback(() => {
    setIsOpen(false)
    setTarget((current) => ({ ...current, wordId: null, text: '' }))
  }, [])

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
