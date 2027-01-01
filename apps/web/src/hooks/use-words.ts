import {
	keepPreviousData,
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
	type QueryClient,
} from '@tanstack/react-query'
import type { WordListFilter, WordListItem, WordTextsResponse } from '@hudeato/schema'
import type { InferResponseType } from 'hono/client'
import { useCallback, useMemo } from 'react'
import { useLimitDialog } from '~/components/billing/limit-dialog'
import { useToast } from '~/components/ui/toast'
import { ApiError, readJson } from '~/lib/api-error'
import { client } from '~/lib/api-client'
import {
	applyWordDetail,
	findCachedWord,
	insertWord,
	invalidateWordCounts,
	patchWord,
	patchWordDetail,
	removeWordFromCache,
} from '~/lib/words/cache'
import { getWord, listWords, lookupWord } from '~/lib/words/api'
import { scheduleDeletion } from '~/lib/words/deletions'
import { hideWord, showWord, useHiddenWords } from '~/lib/words/hidden'
import { wordKeys, wordSetKeys } from '~/lib/words/keys'
import { flattenList, type WordListData } from '~/lib/words/list-cache'
import { createTempWordId, isTempWordId, rememberRenderKey } from '~/lib/words/word-keys'
import type {
	CompleteWordReq,
	CreateWordReq,
	CreateWordSetReq,
	UpdateWordReq,
	UpdateWordSetReq,
	WordDetailResponse,
} from '~/types'

export { wordKeys, wordSetKeys } from '~/lib/words/keys'
export { isTempWordId, wordRenderKey } from '~/lib/words/word-keys'

const CACHE_STALE_TIME = 5 * 60 * 1000

const words = client.api.v1.sets[':setId'].words

export interface UseWordsOptions {
	filter?: WordListFilter
	/** 言葉と意味への部分一致（サーバーで絞る） */
	q?: string
	enabled?: boolean
}

/** 単語セットの言葉を新しい順に、続きを読み込みながら返す */
export function useWords(wordSetId: string, { filter = 'all', q = '', enabled = true }: UseWordsOptions = {}) {
	const hidden = useHiddenWords()
	const query = useInfiniteQuery({
		queryKey: wordKeys.list(wordSetId, filter, q.trim()),
		queryFn: ({ pageParam, signal }) =>
			listWords(wordSetId, { filter, q: q.trim(), cursor: pageParam }, signal),
		initialPageParam: null as string | null,
		getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
		enabled: enabled && !!wordSetId,
		staleTime: CACHE_STALE_TIME,
		// 絞り込みを変える間は前の結果を見せる。別のセットの言葉は見せない
		placeholderData: (previous, previousQuery) =>
			previousQuery?.queryKey[2] === wordSetId ? previous : undefined,
	})
	const items = useMemo(
		() => (query.data ? flattenList(query.data, hidden) : undefined),
		[query.data, hidden],
	)

	return {
		/** 読み込み前は undefined */
		words: items,
		isError: query.isError,
		isFetching: query.isFetching,
		/** 通信できず、取りに行けていない */
		isPaused: query.fetchStatus === 'paused',
		/** 前の条件の結果を見せている */
		isPlaceholderData: query.isPlaceholderData,
		refetch: query.refetch,
		fetchNextPage: query.fetchNextPage,
		hasNextPage: query.hasNextPage,
		isFetchingNextPage: query.isFetchingNextPage,
		isFetchNextPageError: query.isFetchNextPageError,
	}
}

/** セットの言葉の軽い一覧（本文中の収集済みの照合や、流れる言葉の表示に使う） */
export const useWordTexts = (wordSetId: string, enabled = true) => {
	const hidden = useHiddenWords()
	return useQuery({
		queryKey: wordKeys.texts(wordSetId),
		queryFn: async ({ signal }) =>
			readJson<WordTextsResponse>(
				await words.texts.$get({ param: { setId: wordSetId } }, { init: { signal } }),
			),
		select: useCallback(
			(data: WordTextsResponse) => data.items.filter((item) => !hidden.has(item.id)),
			[hidden],
		),
		enabled: enabled && !!wordSetId,
		staleTime: CACHE_STALE_TIME,
	})
}

/** 入力中の言葉が登録済みかと、意味の下書きを調べる */
export const useLookupWord = (wordSetId: string, text: string, enabled = true) =>
	useQuery({
		queryKey: [...wordKeys.bySet(wordSetId), 'lookup', text.trim()],
		queryFn: ({ signal }) => lookupWord(wordSetId, text.trim(), signal),
		enabled: enabled && !!wordSetId && !!text.trim(),
		staleTime: CACHE_STALE_TIME,
	})

// 単語詳細情報の取得
export const useWord = (wordSetId: string, wordId: string, enabled = true) => {
	const queryClient = useQueryClient()
	return useQuery({
		queryKey: wordKeys.single(wordId),
		queryFn: () => getWord(wordSetId, wordId),
		enabled: enabled && !!wordId && !!wordSetId && !isTempWordId(wordId),
		staleTime: CACHE_STALE_TIME,
		// 無い言葉は何度聞いても無い。すぐに知らせる
		retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 3,
		// AI補完中(pending)の間だけ2秒間隔でポーリングし、開いたままの画面に完了を反映する
		refetchInterval: (query) =>
			query.state.data?.data?.completionStatus === 'pending' ? 2000 : false,
		// 一覧の行で先に描き、詳細が届いたら差し替える
		placeholderData: () => {
			const row = findCachedWord(queryClient, wordSetId, wordId)
			// 行には一部の項目しか無い。isPlaceholderData の間は編集に使わないこと
			return row ? ({ error: null, data: row } as unknown as WordDetailResponse) : undefined
		},
	})
}

// ダッシュボード
export const useDashboard = (wordSetId: string, enabled = true) =>
	useQuery({
		queryKey: wordKeys.dashboard(wordSetId),
		queryFn: async () => {
			const res = await client.api.dashboard.summary.$get({
				query: { wordSetId },
			});
			return readJson<InferResponseType<typeof client.api.dashboard.summary.$get, 200>>(res) // 生データのみ返す
		},
		select: (data) => {
			// Streak計算をselectで行う（常に現在時刻で計算）
			let streak = 0;
			if (data.activityTimestamps && data.activityTimestamps.length > 0) {
				// リストを用意
				const activeDates = new Set<string>();
				// リストに日付を追加
				data.activityTimestamps.forEach((ts: number) => {
					// 日付の文字列に変換
					const d = new Date(ts);
					// リストに追加
					activeDates.add(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
				});
				// 今日の日付
				const today = new Date();
				// 昨日の日付
				const yesterday = new Date(today);
				yesterday.setDate(yesterday.getDate() - 1);
				// 日付の文字列に変換
				const formatDate = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
				// チェックする日付
				let checkDate = new Date(today);
				// 今日単語登録していたらStreakを1にする
				if (activeDates.has(formatDate(today))) {
					streak = 1;
					checkDate.setDate(checkDate.getDate() - 1);
					// 今日単語登録をしていなくても、昨日登録していたらStreakを1にする
				} else if (activeDates.has(formatDate(yesterday))) {
					streak = 1;
					checkDate = new Date(yesterday);
					checkDate.setDate(checkDate.getDate() - 1);
				}
				// Streakが1以上なら、さらに過去に遡ってチェック
				if (streak > 0) {
					while (activeDates.has(formatDate(checkDate))) {
						streak++;
						checkDate.setDate(checkDate.getDate() - 1);
					}
				}
				// 全てのifに当てはまらなかったら、streakは0のまま
			}
			return { ...data, streak };
		},
		enabled: enabled && !!wordSetId,
		staleTime: 1000 * 60, // 1 min
		gcTime: 1000 * 60 * 30, // 30 mins
	})

// wordSet一覧の取得
export const useWordSets = (enabled = true) =>
	useQuery({
		queryKey: wordSetKeys.all,
		queryFn: async () => {

			const res = await client.api.v1.sets.$get();
			return readJson<InferResponseType<typeof client.api.v1.sets.$get, 200>>(res)
		},
		staleTime: 1000 * 60 * 5, // 5分キャッシュ
		enabled,
	});

// 単語の検索
export const useSearchWords = (wordSetId: string, q: string, enabled = true) =>
	useQuery({
		queryKey: wordKeys.search(wordSetId, q),
		queryFn: async () => {
			const res = await client.api.v1.sets[":setId"].words.search.$get({
				param: { setId: wordSetId },
				query: { q },
			});
			return readJson<InferResponseType<(typeof words.search)['$get'], 200>>(res)
		},
		enabled: enabled && !!wordSetId && !!q.trim(),
		staleTime: CACHE_STALE_TIME,
		placeholderData: keepPreviousData,
	});

// 楽観的更新を取り消せるように、そのセットの一覧を覚えておく
const snapshotLists = async (queryClient: QueryClient, wordSetId: string) => {
	const filter = {
		queryKey: wordKeys.lists(wordSetId),
		// 初回の読み込みは止めない
		predicate: (query: { state: { data: unknown } }) => query.state.data !== undefined,
	}
	// 進行中の取り直しが、先に反映した内容を古い値で上書きしないようにする
	await queryClient.cancelQueries(filter)
	const lists = queryClient.getQueriesData<WordListData>({ queryKey: wordKeys.lists(wordSetId) })
	const texts = queryClient.getQueryData<WordTextsResponse>(wordKeys.texts(wordSetId))
	return () => {
		lists.forEach(([key, data]) => queryClient.setQueryData(key, data))
		queryClient.setQueryData(wordKeys.texts(wordSetId), texts)
	}
}

const toListMeanings = (meanings: CreateWordReq['meanings']): WordListItem['meanings'] =>
	(meanings ?? []).flatMap(({ meaning, partOfSpeech }) =>
		meaning ? [{ meaning, partOfSpeech: partOfSpeech ?? null }] : [],
	)

// 保存後の姿を1件だけ取り直して、詳細と一覧の両方へ反映する
const refreshWord = async (queryClient: QueryClient, wordSetId: string, wordId: string) => {
	const response = await queryClient
		.fetchQuery({
			queryKey: wordKeys.single(wordId),
			queryFn: () => getWord(wordSetId, wordId),
			staleTime: 0,
		})
		.catch(() => null)
	if (response?.data) applyWordDetail(queryClient, wordSetId, response.data)
}

type CreateWordRes = InferResponseType<typeof words.$post, 201>

// 単語作成（応答を待たずに一覧へ足す。AI が書く様子を見せるときは useCompletionStream）
export const useCreateWord = (wordSetId: string) => {
	const queryClient = useQueryClient()
	const limitDialog = useLimitDialog()
	return useMutation({
		mutationFn: async (data: CreateWordReq) =>
			readJson<CreateWordRes>(await words.$post({ param: { setId: wordSetId }, json: data })),
		onMutate: async (data) => {
			const tempId = createTempWordId()
			const now = new Date().toISOString()
			rememberRenderKey(tempId, tempId)
			await snapshotLists(queryClient, wordSetId)
			insertWord(queryClient, wordSetId, {
				id: tempId,
				text: data.text,
				isMastered: false,
				completionStatus: data.autoComplete === false ? 'done' : 'pending',
				createdAt: now,
				updatedAt: now,
				meanings: toListMeanings(data.meanings),
			})
			return { tempId }
		},
		onSuccess: (response, _, context) => {
			const created = response.data
			if (!created) return
			rememberRenderKey(created.id, context.tempId)
			patchWord(queryClient, wordSetId, context.tempId, {
				id: created.id,
				completionStatus: created.completionStatus,
			})
			invalidateWordCounts(queryClient, wordSetId)
		},
		onError: (error, _, context) => {
			if (context) removeWordFromCache(queryClient, wordSetId, context.tempId)
			limitDialog.handle(error)
		},
	})
}

// 単語更新
export const useUpdateWord = (wordSetId: string) => {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async ({ wordId, data }: { wordId: string; data: UpdateWordReq }) =>
			readJson<unknown>(
				await words[':wordId'].$put({ param: { setId: wordSetId, wordId }, json: data }),
			),
		onMutate: async ({ wordId, data }) => {
			const restore = await snapshotLists(queryClient, wordSetId)
			const detail = queryClient.getQueryData<WordDetailResponse>(wordKeys.single(wordId))
			const meanings = toListMeanings(data.meanings)
			patchWord(queryClient, wordSetId, wordId, {
				text: data.text,
				...(meanings.length > 0 ? { meanings } : {}),
			})
			patchWordDetail(queryClient, wordId, {
				text: data.text,
				locationLabel: data.locationLabel ?? null,
				imageKey: data.imageKey ?? null,
			})
			return { restore, detail }
		},
		onError: (_, { wordId }, context) => {
			context?.restore()
			if (context?.detail) queryClient.setQueryData(wordKeys.single(wordId), context.detail)
		},
		onSuccess: async (_, { wordId }) => {
			await refreshWord(queryClient, wordSetId, wordId)
			invalidateWordCounts(queryClient, wordSetId)
		},
	})
}

// AI補完のキック（チャット文脈つき再補完 POST /:wordId/complete）
// targets省略時は空欄のみ補完、targets指定時はその欄だけ上書き再生成
export const useCompleteWord = (wordSetId: string) => {
	const queryClient = useQueryClient()
	const limitDialog = useLimitDialog()
	return useMutation({
		mutationFn: async ({ wordId, data }: { wordId: string; data: CompleteWordReq }) =>
			readJson<InferResponseType<(typeof words)[':wordId']['complete']['$post'], 202>>(
				await words[':wordId'].complete.$post({ param: { setId: wordSetId, wordId }, json: data }),
			),
		onMutate: async ({ wordId }) => {
			const restore = await snapshotLists(queryClient, wordSetId)
			patchWord(queryClient, wordSetId, wordId, { completionStatus: 'pending' })
			return { restore }
		},
		onError: (error, _, context) => {
			context?.restore()
			limitDialog.handle(error)
		},
		onSuccess: (_, { wordId }) => refreshWord(queryClient, wordSetId, wordId),
	})
}

const requestDelete = async (wordSetId: string, wordId: string) =>
	readJson<unknown>(
		await words[':wordId'].$delete(
			{ param: { setId: wordSetId, wordId } },
			// 画面を閉じる直前に送っても届くようにする
			{ init: { keepalive: true } },
		),
	)

// 単語削除（すぐ送る）
export const useDeleteWord = (wordSetId: string) => {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: (wordId: string) => requestDelete(wordSetId, wordId),
		onMutate: async (wordId) => {
			const restore = await snapshotLists(queryClient, wordSetId)
			// 詳細を開いている画面は、これを見て閉じる
			hideWord(wordId)
			removeWordFromCache(queryClient, wordSetId, wordId)
			return { restore }
		},
		onError: (_, __, context) => context?.restore(),
		onSuccess: () => invalidateWordCounts(queryClient, wordSetId),
		onSettled: (_, __, wordId) => showWord(wordId),
	})
}

/**
 * すぐ画面から消して「取り消す」を出し、知らせが消えてからサーバーへ送る。
 * 保存前（仮の id）の言葉は消せないので false を返す
 */
export const useDeleteWordWithUndo = (wordSetId: string) => {
	const queryClient = useQueryClient()
	const toast = useToast()
	return useCallback(
		(word: { id: string; text: string }) => {
			if (isTempWordId(word.id)) return false
			const deletion = scheduleDeletion(word.id, async () => {
				try {
					await requestDelete(wordSetId, word.id)
					removeWordFromCache(queryClient, wordSetId, word.id)
					invalidateWordCounts(queryClient, wordSetId)
				} catch {
					toast.show({
						tone: 'danger',
						message: `「${word.text}」を削除できませんでした`,
					})
				}
			})
			toast.show({
				id: `delete:${word.id}`,
				message: `「${word.text}」を削除しました`,
				action: { label: '取り消す', onAction: () => void deletion.undo() },
				onClose: () => void deletion.commit(),
			})
			return true
		},
		[queryClient, toast, wordSetId],
	)
}

// WordSet作成
export const useCreateWordSet = () => {
	const queryClient = useQueryClient()
	const limitDialog = useLimitDialog()
	return useMutation({
		mutationFn: async (data: CreateWordSetReq) =>
			readJson<InferResponseType<typeof client.api.v1.sets.$post, 201>>(
				await client.api.v1.sets.$post({ json: data }),
			),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: wordSetKeys.all })
		},
		onError: (error) => void limitDialog.handle(error),
	})
}

// WordSet更新
export const useUpdateWordSet = () => {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async ({ setId, data }: { setId: string; data: UpdateWordSetReq }) =>
			readJson<InferResponseType<(typeof client.api.v1.sets)[':setId']['$put'], 200>>(
				await client.api.v1.sets[':setId'].$put({ param: { setId }, json: data }),
			),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: wordSetKeys.all })
		},
	})
}

// WordSet削除
export const useDeleteWordSet = () => {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (setId: string) =>
			readJson<InferResponseType<(typeof client.api.v1.sets)[':setId']['$delete'], 200>>(
				await client.api.v1.sets[':setId'].$delete({ param: { setId } }),
			),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: wordSetKeys.all })
		},
	})
}
