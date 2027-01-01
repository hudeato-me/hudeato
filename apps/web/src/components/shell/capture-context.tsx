import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { CaptureSheet } from '~/components/capture/CaptureSheet'
import { useCaptureSession, type FlightOrigin } from '~/components/capture/use-capture-session'
import { useToast } from '~/components/ui/toast'
import { useWordDetail } from '~/hooks/use-word-detail'
import { useRemoveWordNow } from '~/hooks/use-words'
import { completionStoreFor } from '~/lib/completion/client-store'
import { EMPTY_DRAFT, type CaptureDraft } from '~/lib/capture/draft'
import { useQueryClient } from '@tanstack/react-query'

export interface CaptureApi {
  /** 言葉を集める面を開く。text や source を渡すと入力済みの状態で始める */
  openCapture: (options?: { text?: string; source?: string }) => void
  /** 面を開かずに集めて、知らせる（本文で選んだ言葉など） */
  collectNow: (
    word: { text: string; source?: string },
    origin: FlightOrigin,
    /** undoable なら、知らせから取り消せる（入力欄を通さずに集めたとき） */
    options?: { undoable?: boolean },
  ) => void
  /** 集めた言葉の詳細を開く（選択中のセットの言葉） */
  openWord: (wordId: string, options?: { setId?: string }) => void
}

const CaptureContext = createContext<CaptureApi | null>(null)

export function useCapture(): CaptureApi {
  const api = useContext(CaptureContext)
  if (!api) throw new Error('useCapture は CaptureProvider の中で使ってください')
  return api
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
  // 開いた時点のセットを保つ（面の中で切り替えられる）
  const [target, setTarget] = useState<string | null>(null)
  const isOpenRef = useRef(isOpen)
  isOpenRef.current = isOpen
  const queryClient = useQueryClient()
  const toast = useToast()
  const { openWord } = useWordDetail()

  const getIsOpen = useCallback(() => isOpenRef.current, [])
  const session = useCaptureSession({
    isOpen: getIsOpen,
    reopen: (draft, setId) => {
      session.setDraft(draft)
      setTarget(setId)
      setIsOpen(true)
    },
  })
  const { setDraft, collectWord, forget, forgetFinished } = session
  const removeWord = useRemoveWordNow(wordSetId ?? '')

  const openCapture = useCallback<CaptureApi['openCapture']>(
    (options) => {
      if (!wordSetId) {
        onMissingSet()
        return
      }
      setTarget(wordSetId)
      const text = options?.text?.trim()
      // 何も渡されなければ、前の書きかけから続ける
      if (options?.source !== undefined) setDraft({ ...EMPTY_DRAFT, text: text ?? '', source: options.source })
      else if (text) setDraft((draft): CaptureDraft => ({ ...draft, text }))
      setIsOpen(true)
    },
    [wordSetId, onMissingSet, setDraft],
  )

  const collectNow = useCallback<CaptureApi['collectNow']>(
    (word, origin, options) => {
      if (!wordSetId) {
        onMissingSet()
        return
      }
      const text = word.text.trim()
      const draft = { ...EMPTY_DRAFT, text, source: word.source ?? '' }
      void collectWord(wordSetId, draft, origin).then((result) => {
        const show = (
          message: string,
          wordId: string | null,
          action = wordId
            ? { label: '見る', onAction: () => openWord(wordId, { setId: wordSetId }) }
            : undefined,
        ) => toast.show({ id: `collect:${text}`, message, action })
        if (!result) return show(`「${text}」はすでに集めています`, null)
        if ('duplicate' in result) return show(`「${text}」はすでに集めています`, result.duplicate.id)
        void result.handle.saved.then((wordId) => {
          if (wordId) {
            const undo = {
              label: '取り消す',
              onAction: () => {
                forget(result.handle.key)
                removeWord({ id: wordId, text })
              },
            }
            show(`「${text}」を集めました`, wordId, options?.undoable ? undo : undefined)
          }
          else if (completionStoreFor(queryClient).get(result.handle.key)?.phase === 'rejected') {
            show(`「${text}」を保存できませんでした`, null)
          }
        })
      })
    },
    [wordSetId, onMissingSet, collectWord, forget, removeWord, toast, openWord, queryClient],
  )

  const close = useCallback(() => {
    setIsOpen(false)
    // 保存できなかった言葉は、次に開いたときにも送り直せるように残す
    forgetFinished(
      (row) => !!row.key && completionStoreFor(queryClient).get(row.key)?.phase === 'rejected',
    )
  }, [forgetFinished, queryClient])

  const openFromSheet = useCallback(
    (wordId: string, setId: string) => {
      close()
      // 面が閉じ終わってから移る（useWordDetail が待つ）
      openWord(wordId, { setId })
    },
    [close, openWord],
  )

  const api = useMemo<CaptureApi>(
    () => ({ openCapture, collectNow, openWord }),
    [openCapture, collectNow, openWord],
  )

  return (
    <CaptureContext.Provider value={api}>
      {children}
      <CaptureSheet
        open={isOpen}
        onClose={close}
        setId={target}
        onChangeSet={setTarget}
        onOpenWord={openFromSheet}
        session={session}
      />
    </CaptureContext.Provider>
  )
}
