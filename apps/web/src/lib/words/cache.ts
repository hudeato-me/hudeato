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

// ホームの「最近の言葉」の件数（API の summary と揃える）
const RECENT_LIMIT = 10

type RecentWord = { id: string; text: string; meaning: string | null }

const joinMeanings = (meanings: WordListItem['meanings']) =>
  meanings.map((m) => m.meaning).join(', ') || null

const updateRecent = (
  queryClient: QueryClient,
  wordSetId: string,
  update: (items: RecentWord[]) => RecentWord[],
) =>
  queryClient.setQueryData<{ recentWords?: RecentWord[] }>(wordKeys.dashboard(wordSetId), (data) =>
    data?.recentWords ? { ...data, recentWords: update(data.recentWords) } : data,
  )

/** 言葉が増えたり減ったりしたら、登録済みの照合と検索の結果は取り直す */
const refreshLookups = (queryClient: QueryClient, wordSetId: string) => {
  for (const kind of ['lookup', 'search']) {
    void queryClient.invalidateQueries({ queryKey: [...wordKeys.bySet(wordSetId), kind] })
  }
}

/** 新しい言葉を、条件に合う一覧の先頭へ足す */
export function insertWord(queryClient: QueryClient, wordSetId: string, item: WordListItem) {
  refreshLookups(queryClient, wordSetId)
  for (const [key, data] of listQueries(queryClient, wordSetId)) {
    if (!data) continue
    const params = key[key.length - 1] as WordListParams
    if (matchesList(item, params)) queryClient.setQueryData(key, insertListItem(data, item))
  }
  updateRecent(queryClient, wordSetId, (items) =>
    [
      { id: item.id, text: item.text, meaning: joinMeanings(item.meanings) },
      ...items.filter((existing) => existing.id !== item.id),
    ].slice(0, RECENT_LIMIT),
  )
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
  // 仮の id がサーバーの id に替わった（＝保存された）。送信中に引いた照合と検索を取り直す
  if (patch.id) refreshLookups(queryClient, wordSetId)
  queryClient.setQueriesData<WordListData>({ queryKey: wordKeys.lists(wordSetId) }, (data) =>
    data ? updateListItem(data, wordId, (item) => ({ ...item, ...patch })) : data,
  )
  updateRecent(queryClient, wordSetId, (items) =>
    items.map((item) =>
      item.id === wordId
        ? {
            id: patch.id ?? item.id,
            text: patch.text ?? item.text,
            meaning: patch.meanings ? joinMeanings(patch.meanings) : item.meaning,
          }
        : item,
    ),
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
  refreshLookups(queryClient, wordSetId)
  queryClient.setQueriesData<WordListData>({ queryKey: wordKeys.lists(wordSetId) }, (data) =>
    data ? removeListItem(data, wordId) : data,
  )
  updateRecent(queryClient, wordSetId, (items) => items.filter((item) => item.id !== wordId))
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
