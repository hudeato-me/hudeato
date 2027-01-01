import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { selectedSetKey } from '~/lib/query-client'
import { useWordSetsQuery, type WordSet } from './queries'
import { WordSetSheet } from './WordSetSheet'

type WordSetContextValue = {
  wordSets: WordSet[]
  /** 選択中のセット。セットが1つも無い、または届く前は null */
  selectedSet: WordSet | null
  selectWordSet: (wordSetId: string) => void
  /** セット一覧の取得状態。「無い」と「まだ届いていない」「取れなかった」を区別する */
  status: 'loading' | 'error' | 'ready'
  refetch: () => void
  isRefetching: boolean
  /** セットを切り替える・作るシートを開く */
  openSetSheet: (mode?: 'pick' | 'create') => void
}

const WordSetContext = createContext<WordSetContextValue | null>(null)

export function WordSetProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  const query = useWordSetsQuery()
  const [storedId, setStoredId] = useState<string | null>(null)
  const [sheet, setSheet] = useState<'pick' | 'create' | null>(null)

  useEffect(() => {
    void AsyncStorage.getItem(selectedSetKey(userId))
      .then((id) => setStoredId((current) => current ?? id))
      .catch(() => {})
  }, [userId])

  const selectWordSet = useCallback(
    (wordSetId: string) => {
      setStoredId(wordSetId)
      void AsyncStorage.setItem(selectedSetKey(userId), wordSetId).catch(() => {})
    },
    [userId],
  )

  const wordSets = useMemo(() => query.data ?? [], [query.data])
  // 保存してあるセットがもう無ければ、先頭のセットを選ぶ
  const selectedSet = wordSets.find((set) => set.id === storedId) ?? wordSets[0] ?? null
  const status = query.data ? 'ready' : query.isError ? 'error' : 'loading'
  const { refetch: refetchSets, isRefetching } = query

  const value = useMemo<WordSetContextValue>(
    () => ({
      wordSets,
      selectedSet,
      selectWordSet,
      status,
      refetch: () => void refetchSets(),
      isRefetching,
      openSetSheet: (mode = 'pick') => setSheet(mode),
    }),
    [wordSets, selectedSet, selectWordSet, status, refetchSets, isRefetching],
  )

  return (
    <WordSetContext.Provider value={value}>
      {children}
      <WordSetSheet mode={sheet} onChangeMode={setSheet} />
    </WordSetContext.Provider>
  )
}

export function useWordSets() {
  const context = useContext(WordSetContext)
  if (!context) throw new Error('WordSetProvider の中で使ってください')
  return context
}
