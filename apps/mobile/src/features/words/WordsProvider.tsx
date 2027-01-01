import { useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useStore } from '~/lib/store'
import { useToast } from '~/ui/Toast'
import { createCaptureDraft } from './capture-draft'
import { captureOfWord, createCaptureStore, type Capture } from './capture-store'
import { createDeletionStore } from './deletion'
import { FlightOverlay } from './Flight'
import { createLandingStore } from './landing'

type WordsContextValue = {
  captures: ReturnType<typeof createCaptureStore>
  deletions: ReturnType<typeof createDeletionStore>
  landing: ReturnType<typeof createLandingStore>
  /** 集める画面の書きかけ */
  captureDraft: ReturnType<typeof createCaptureDraft>
}

const WordsContext = createContext<WordsContextValue | null>(null)

/** 言葉まわりの、画面をまたいで持つ状態。UserDataProvider の内側に置く（1人分ずつ）。 */
export function WordsProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [value] = useState<WordsContextValue>(() => ({
    captures: createCaptureStore(queryClient, userId, toast),
    deletions: createDeletionStore(queryClient, toast),
    landing: createLandingStore(),
    captureDraft: createCaptureDraft(userId),
  }))

  useEffect(() => () => value.deletions.dispose(), [value])
  useEffect(() => value.captures.start(), [value])

  return (
    <WordsContext.Provider value={value}>
      {children}
      <FlightOverlay landing={value.landing} />
    </WordsContext.Provider>
  )
}

export function useWordsStores() {
  const context = useContext(WordsContext)
  if (!context) throw new Error('WordsProvider の中で使ってください')
  return context
}

/** その言葉の生成の途中経過（無ければ undefined）。 */
export function useWordCapture(wordId: string): Capture | undefined {
  const { captures } = useWordsStores()
  return useStore(
    captures,
    useMemo(() => captureOfWord(wordId), [wordId]),
  )
}

export function useCapture(key: string): Capture | undefined {
  const { captures } = useWordsStores()
  return useStore(
    captures,
    useMemo(() => (state: ReadonlyMap<string, Capture>) => state.get(key), [key]),
  )
}

/** 削除の取り消しを待っている言葉。一覧からは外して見せる。 */
export function useHiddenWords() {
  const { deletions } = useWordsStores()
  return useStore(deletions, selectHidden)
}

const selectHidden = (state: { hidden: ReadonlySet<string> }) => state.hidden
