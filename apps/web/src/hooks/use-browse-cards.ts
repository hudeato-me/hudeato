import { CARD_PAGE_SIZE, type Card, type CardsBatchResponse } from '@hudeato/schema'
import { useQueries } from '@tanstack/react-query'
import { useMemo } from 'react'
import { readJson } from '~/lib/api-error'
import { client } from '~/lib/api-client'
import { wordKeys } from '~/lib/words/keys'
import { isTempWordId } from '~/lib/words/word-keys'

// 1回に取る枚数。本は数枚先まで見えればよいので小さく区切る
const CHUNK = Math.min(20, CARD_PAGE_SIZE)
// いまのページから、この範囲の中身を用意しておく
const BEHIND = 3
const AHEAD = 6
const STALE_TIME_MS = 5 * 60 * 1000

const fetchChunk = async (setId: string, wordIds: string[], signal: AbortSignal) =>
  readJson<CardsBatchResponse>(
    await client.api.v1.cards[':setId'].batch.$post(
      { param: { setId }, json: { wordIds } },
      { init: { signal } },
    ),
  )

/** 開いているページの前後のカードの中身。意味の無い言葉は含まれない */
export function useBrowseCards(setId: string, wordIds: string[], index: number) {
  const first = Math.floor(Math.max(0, index - BEHIND) / CHUNK)
  const last = Math.floor(Math.max(0, Math.min(wordIds.length - 1, index + AHEAD)) / CHUNK)
  const chunks: string[][] = []
  for (let chunk = first; chunk <= last; chunk++) {
    const ids = wordIds.slice(chunk * CHUNK, (chunk + 1) * CHUNK).filter((id) => !isTempWordId(id))
    if (ids.length > 0) chunks.push(ids)
  }

  const results = useQueries({
    queries: chunks.map((ids) => ({
      queryKey: [...wordKeys.bySet(setId), 'cards', ids],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchChunk(setId, ids, signal),
      staleTime: STALE_TIME_MS,
    })),
  })

  const signature = results.map((result) => result.dataUpdatedAt).join()
  return useMemo(() => {
    const cards = new Map<string, Card>()
    const answered = new Set<string>()
    results.forEach((result, i) => {
      if (!result.data) return
      chunks[i].forEach((id) => answered.add(id))
      result.data.cards.forEach((card) => cards.set(card.wordId, card))
    })
    return {
      cards,
      /** サーバーの返事があった言葉。ここにあって cards に無ければ、意味がまだ無い */
      answered,
      isError: results.some((result) => result.isError && !result.data),
      isPaused: results.some((result) => !result.data && result.fetchStatus === 'paused'),
      refetch: () => results.forEach((result) => void result.refetch()),
    }
    // 返ってきた中身が変わったときだけ作り直す
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, results.map((result) => result.fetchStatus).join(), index])
}
