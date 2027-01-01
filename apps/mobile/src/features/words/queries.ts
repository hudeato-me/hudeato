import type { WordListFilter, WordListItem, WordListResponse } from '@hudeato/schema'
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query'
import type { InferResponseType } from 'hono/client'
import { client, parseResponse } from '~/lib/api-client'
import { wordSetKeys, type WordSet } from '~/features/word-sets/queries'
import { meaningText } from './meaning-text'

type Words = (typeof client.api.v1.sets)[':setId']['words']

export type WordDetail = NonNullable<InferResponseType<Words[':wordId']['$get'], 200>['data']>
export type Dashboard = InferResponseType<typeof client.api.dashboard.summary.$get, 200>
export type ListParams = { q: string; filter: WordListFilter }

// セット配下はまとめて取り直せるように、すべて ['words', setId] から始める
export const wordKeys = {
  set: (setId: string) => ['words', setId] as const,
  list: (setId: string, params: ListParams) => ['words', setId, 'list', params] as const,
  detail: (setId: string, wordId: string) => ['words', setId, 'detail', wordId] as const,
  texts: (setId: string) => ['words', setId, 'texts'] as const,
  dashboard: (setId: string) => ['words', setId, 'dashboard'] as const,
}

const withMeaningText = <Meaning extends { meaning: string }>(meaning: Meaning) => ({
  ...meaning,
  meaning: meaningText(meaning.meaning),
})
const withMeaningTexts = <Word extends { meanings: { meaning: string }[] }>(word: Word): Word => ({
  ...word,
  meanings: word.meanings.map(withMeaningText),
})
const selectList = (data: InfiniteData<WordListResponse>) => ({
  ...data,
  pages: data.pages.map((page) => ({ ...page, items: page.items.map(withMeaningTexts) })),
})
const selectDashboard = (dashboard: Dashboard): Dashboard => ({
  ...dashboard,
  recentWords: dashboard.recentWords.map((word) => ({
    ...word,
    meaning: word.meaning && (meaningText(word.meaning) || null),
  })),
})

/** 補完中の言葉がある間だけ、この間隔で取り直す */
const PENDING_POLL_MS = 2500

export function useWordList(setId: string | undefined, params: ListParams) {
  return useInfiniteQuery({
    queryKey: wordKeys.list(setId ?? '', params),
    queryFn: ({ pageParam }) =>
      parseResponse(
        client.api.v1.sets[':setId'].words.$get({
          param: { setId: setId! },
          query: { cursor: pageParam, q: params.q || undefined, filter: params.filter },
        }),
      ) as Promise<WordListResponse>,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: !!setId,
    select: selectList,
    // 検索語や絞り込みを変えた直後に、一覧が空になって点滅しないようにする
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      query.state.data?.pages.some((page) =>
        page.items.some((item) => item.completionStatus === 'pending'),
      )
        ? PENDING_POLL_MS
        : false,
  })
}

export function useWordDetail(setId: string | undefined, wordId: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: wordKeys.detail(setId ?? '', wordId),
    queryFn: async () => {
      const response = await parseResponse(
        client.api.v1.sets[':setId'].words[':wordId'].$get({
          param: { setId: setId!, wordId },
        }),
      )
      return response.data as WordDetail
    },
    enabled: !!setId && !!wordId,
    select: withMeaningTexts<WordDetail>,
    refetchInterval: (query) =>
      query.state.data?.completionStatus === 'pending' ? PENDING_POLL_MS : false,
    // 一覧で見ていた言葉と意味は、届く前から出す
    placeholderData: () => {
      const item = findListItem(queryClient, setId ?? '', wordId)
      return item ? toPlaceholderDetail(item, setId ?? '') : undefined
    },
  })
}

export function useWordTexts(setId: string | undefined) {
  return useQuery({
    queryKey: wordKeys.texts(setId ?? ''),
    queryFn: async () => {
      const response = await parseResponse(
        client.api.v1.sets[':setId'].words.texts.$get({ param: { setId: setId! } }),
      )
      return response.items
    },
    enabled: !!setId,
  })
}

export function useDashboard(setId: string | undefined) {
  return useQuery({
    queryKey: wordKeys.dashboard(setId ?? ''),
    queryFn: () =>
      parseResponse(client.api.dashboard.summary.$get({ query: { wordSetId: setId! } })),
    enabled: !!setId,
    select: selectDashboard,
  })
}

const listEntries = (queryClient: QueryClient, setId: string) =>
  queryClient.getQueriesData<InfiniteData<WordListResponse>>({
    queryKey: ['words', setId, 'list'],
  })

function findListItem(queryClient: QueryClient, setId: string, wordId: string) {
  for (const [, data] of listEntries(queryClient, setId)) {
    for (const page of data?.pages ?? []) {
      const found = page.items.find((item) => item.id === wordId)
      if (found) return found
    }
  }
  return undefined
}

// 詳細が届くまでの仮の姿。一覧に無い項目は空にする
const toPlaceholderDetail = (item: WordListItem, setId: string): WordDetail => ({
  id: item.id,
  wordSetId: setId,
  text: item.text,
  locationLabel: null,
  imageKey: null,
  isMastered: item.isMastered,
  completionStatus: item.completionStatus,
  lastReviewedAt: null,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
  meanings: item.meanings.map((meaning, index) => ({
    id: `placeholder-${index}`,
    meaning: meaning.meaning,
    partOfSpeech: meaning.partOfSpeech,
    phonetic: null,
    example: null,
    collocation: null,
    synonym: null,
    etymology: null,
    source: null,
    slot: index + 1,
    isRemembered: false,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  })),
})

/**
 * 集めた言葉を、取り直しを待たずに一覧・ホーム・眺めるの先頭に置く。
 * 紙片が飛んでいく先が、着く前にできているようにするため。
 */
export function insertCollectedWord(
  queryClient: QueryClient,
  setId: string,
  word: { id: string; text: string; completionStatus: WordListItem['completionStatus'] },
) {
  const now = new Date().toISOString()
  const item: WordListItem = {
    ...word,
    isMastered: false,
    createdAt: now,
    updatedAt: now,
    meanings: [],
  }

  // 検索や「覚えた」の一覧には入らないので、絞り込みの無い一覧だけに足す
  for (const [key, data] of listEntries(queryClient, setId)) {
    const params = key[3] as ListParams | undefined
    if (!data || params?.q || params?.filter === 'mastered') continue
    const [first, ...rest] = data.pages
    if (!first || first.items.some((existing) => existing.id === item.id)) continue
    queryClient.setQueryData<InfiniteData<WordListResponse>>(key, {
      ...data,
      pages: [{ ...first, items: [item, ...first.items] }, ...rest],
    })
  }

  queryClient.setQueryData<{ id: string; text: string; isMastered: boolean }[]>(
    wordKeys.texts(setId),
    (items) =>
      items && !items.some((existing) => existing.id === item.id)
        ? [{ id: item.id, text: item.text, isMastered: false }, ...items]
        : items,
  )

  queryClient.setQueryData<Dashboard>(wordKeys.dashboard(setId), (dashboard) =>
    dashboard && !dashboard.recentWords.some((existing) => existing.id === item.id)
      ? {
          ...dashboard,
          totalWords: dashboard.totalWords + 1,
          activityTimestamps: [...dashboard.activityTimestamps, Date.now()],
          recentWords: [
            { id: item.id, text: item.text, createdAt: now, updatedAt: now, meaning: null },
            ...dashboard.recentWords,
          ],
        }
      : dashboard,
  )

  queryClient.setQueryData<WordSet[]>(wordSetKeys.all, (sets) =>
    sets?.map((set) => (set.id === setId ? { ...set, wordCount: set.wordCount + 1 } : set)),
  )
}

/** 言葉が変わったあとに、そのセットの表示と件数を取り直す。 */
export function refreshWords(queryClient: QueryClient, setId: string) {
  void queryClient.invalidateQueries({ queryKey: wordKeys.set(setId) })
  void queryClient.invalidateQueries({ queryKey: wordSetKeys.all })
}

/** 削除した言葉を、取り直しを待たずに画面から外す。 */
export function removeFromCaches(queryClient: QueryClient, setId: string, wordId: string) {
  for (const [key, data] of listEntries(queryClient, setId)) {
    if (!data) continue
    queryClient.setQueryData<InfiniteData<WordListResponse>>(key, {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        items: page.items.filter((item) => item.id !== wordId),
      })),
    })
  }
  queryClient.setQueryData<{ id: string }[]>(wordKeys.texts(setId), (items) =>
    items?.filter((item) => item.id !== wordId),
  )
  queryClient.setQueryData<Dashboard>(wordKeys.dashboard(setId), (dashboard) =>
    dashboard
      ? {
          ...dashboard,
          recentWords: dashboard.recentWords.filter((item) => item.id !== wordId),
        }
      : dashboard,
  )
  queryClient.removeQueries({ queryKey: wordKeys.detail(setId, wordId) })
}
