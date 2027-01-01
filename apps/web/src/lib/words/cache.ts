import type { WordListItem, WordMeaningDetail, WordTextsResponse } from '@hudeato/schema'
import type { QueryClient } from '@tanstack/react-query'
import type { WordDetailResponse, WordWithDetails } from '~/types'
import { studyKeys } from '~/lib/study/keys'
import { wordKeys, wordSetKeys } from './keys'
import {
  findListItem,
  insertListItem,
  matchesList,
  removeListItem,
  updateListItem,
  type WordListData,
  type WordListParams,
} from './list-cache'

// 言葉を足した・変えた・消した結果を、取り直しを待たずにすべての場所へ反映する

const listQueries = (queryClient: QueryClient, wordSetId: string) =>
  queryClient.getQueriesData<WordListData>({ queryKey: wordKeys.lists(wordSetId) })

const updateTexts = (
  queryClient: QueryClient,
  wordSetId: string,
  update: (items: WordTextsResponse['items']) => WordTextsResponse['items'],
) =>
  queryClient.setQueryData<WordTextsResponse>(wordKeys.texts(wordSetId), (data) =>
    data ? { items: update(data.items) } : data,
  )

/** 一覧のどれかにある、その言葉 */
export function findCachedWord(
  queryClient: QueryClient,
  wordSetId: string,
  wordId: string,
): WordListItem | undefined {
  for (const [, data] of listQueries(queryClient, wordSetId)) {
    const found = findListItem(data, wordId)
    if (found) return found
  }
}

/** 新しい言葉を、条件に合う一覧の先頭へ足す */
export function insertWord(queryClient: QueryClient, wordSetId: string, item: WordListItem) {
  for (const [key, data] of listQueries(queryClient, wordSetId)) {
    if (!data) continue
    const params = key[key.length - 1] as WordListParams
    if (matchesList(item, params)) queryClient.setQueryData(key, insertListItem(data, item))
  }
  updateTexts(queryClient, wordSetId, (items) => [
    { id: item.id, text: item.text, isMastered: item.isMastered },
    ...items.filter((existing) => existing.id !== item.id),
  ])
}

export function patchWord(
  queryClient: QueryClient,
  wordSetId: string,
  wordId: string,
  patch: Partial<WordListItem>,
) {
  queryClient.setQueriesData<WordListData>({ queryKey: wordKeys.lists(wordSetId) }, (data) =>
    data ? updateListItem(data, wordId, (item) => ({ ...item, ...patch })) : data,
  )
  updateTexts(queryClient, wordSetId, (items) =>
    items.map((item) =>
      item.id === wordId
        ? {
            id: patch.id ?? item.id,
            text: patch.text ?? item.text,
            isMastered: patch.isMastered ?? item.isMastered,
          }
        : item,
    ),
  )
}

export function removeWordFromCache(queryClient: QueryClient, wordSetId: string, wordId: string) {
  queryClient.setQueriesData<WordListData>({ queryKey: wordKeys.lists(wordSetId) }, (data) =>
    data ? removeListItem(data, wordId) : data,
  )
  updateTexts(queryClient, wordSetId, (items) => items.filter((item) => item.id !== wordId))
  queryClient.removeQueries({ queryKey: wordKeys.single(wordId) })
}

export function patchWordDetail(
  queryClient: QueryClient,
  wordId: string,
  patch: Partial<WordWithDetails>,
) {
  queryClient.setQueryData<WordDetailResponse>(wordKeys.single(wordId), (response) =>
    response?.data ? { ...response, data: { ...response.data, ...patch } } : response,
  )
}

/** 補完が終わって届いた意味を、詳細の行に入れる（日時は次の取得で正しくなる） */
export function patchDetailMeanings(
  queryClient: QueryClient,
  wordId: string,
  meanings: WordMeaningDetail[],
) {
  const now = new Date().toISOString()
  queryClient.setQueryData<WordDetailResponse>(wordKeys.single(wordId), (response) => {
    if (!response?.data) return response
    const existing = new Map(response.data.meanings.map((meaning) => [meaning.id, meaning]))
    return {
      ...response,
      data: {
        ...response.data,
        completionStatus: 'done',
        meanings: meanings.map((meaning) => ({
          createdAt: existing.get(meaning.id)?.createdAt ?? now,
          updatedAt: now,
          ...meaning,
        })),
      },
    }
  })
}

/** 詳細を取得した結果を、一覧の行にも反映する */
export function applyWordDetail(queryClient: QueryClient, wordSetId: string, word: WordWithDetails) {
  patchWord(queryClient, wordSetId, word.id, {
    text: word.text,
    completionStatus: word.completionStatus,
    meanings: word.meanings.map(({ meaning, partOfSpeech }) => ({ meaning, partOfSpeech })),
  })
}

/** 数や並びを持つ画面は、次に見るときに取り直す */
export function invalidateWordCounts(queryClient: QueryClient, wordSetId: string) {
  void queryClient.invalidateQueries({ queryKey: wordKeys.dashboard(wordSetId) })
  void queryClient.invalidateQueries({ queryKey: wordSetKeys.all })
  void queryClient.invalidateQueries({ queryKey: studyKeys.set(wordSetId) })
}
