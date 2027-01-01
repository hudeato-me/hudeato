import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { editStoreFor } from '~/lib/words/edit-client'
import { withChanges, type WordChange } from '~/lib/words/edits'
import type { WordWithDetails } from '~/types'

/** 詳細でその場で直す。直した内容はすぐ重ねて見せ、裏で保存する */
export function useWordEdits(wordSetId: string, wordId: string, word: WordWithDetails | null | undefined) {
  const store = editStoreFor(useQueryClient())
  const state = useSyncExternalStore(
    store.subscribe,
    () => store.get(wordId),
    () => undefined,
  )
  const view = useMemo(
    () => (word ? withChanges(word, state?.changes ?? []) : word),
    [word, state],
  )
  const edit = useCallback(
    (change: WordChange) => store.edit(wordSetId, wordId, change),
    [store, wordSetId, wordId],
  )
  const retry = useCallback(() => store.retry(wordId), [store, wordId])

  return { word: view, status: state?.status, edit, retry }
}
