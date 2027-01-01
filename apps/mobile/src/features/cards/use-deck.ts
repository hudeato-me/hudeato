// 単語帳の束。順番・中身・何枚目かと、記録の送信を持つ。
import { CARD_PAGE_SIZE, type Card, type StudyScope } from '@hudeato/schema'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { client, errorStatus, parseResponse } from '~/lib/api-client'
import { useToast } from '~/ui/Toast'

const FIRST_PAGE = 30
// 残りがこれを切ったら、続きを先に取っておく
const PREFETCH_REMAINING = 20
const RATE_LIMIT_DELAYS = [1000, 2000, 4000, 8000]

type Deck =
  | { status: 'loading' }
  | { status: 'error'; isOffline: boolean }
  | {
      status: 'ready'
      order: string[]
      cards: Record<string, Card>
      /** order の先頭から何枚ぶんの中身を持っているか */
      loaded: number
    }

export type Swipe = {
  wordId: string
  remembered: boolean
  /** 取り消しに使う記録の ID。送れなかったら null */
  logIds: Promise<string[] | null>
}

const byId = (cards: Card[]) => Object.fromEntries(cards.map((card) => [card.wordId, card]))

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** replay を渡すと、取り直さずにその札だけで束を作る。 */
export function useDeck(setId: string, scope: StudyScope, replay: Card[] | null) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [deck, setDeck] = useState<Deck>(() =>
    replay
      ? {
          status: 'ready',
          order: replay.map((card) => card.wordId),
          cards: byId(replay),
          loaded: replay.length,
        }
      : { status: 'loading' },
  )
  const [index, setIndex] = useState(0)
  const [history, setHistory] = useState<Swipe[]>([])
  const [attempt, setAttempt] = useState(0)
  const [pageError, setPageError] = useState(false)
  // 記録と取り消しは、指で操作した順に1件ずつ送る
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const hasRecorded = useRef(false)

  useEffect(() => {
    if (replay) return
    let isStale = false
    setDeck({ status: 'loading' })
    parseResponse(
      client.api.v1.cards[':setId'].$get({
        param: { setId },
        query: { scope, limit: FIRST_PAGE },
      }),
    )
      .then((response) => {
        if (isStale) return
        const cards = byId(response.cards)
        const head = response.wordIds.slice(0, FIRST_PAGE)
        const usable = head.filter((id) => cards[id])
        setDeck({
          status: 'ready',
          order: [...usable, ...response.wordIds.slice(FIRST_PAGE)],
          cards,
          loaded: usable.length,
        })
      })
      .catch((error: unknown) => {
        if (!isStale) setDeck({ status: 'error', isOffline: errorStatus(error) === undefined })
      })
    return () => {
      isStale = true
    }
  }, [setId, scope, replay, attempt])

  const needsPage =
    deck.status === 'ready' &&
    deck.loaded < deck.order.length &&
    deck.loaded - index < PREFETCH_REMAINING
  const isFetchingPage = useRef(false)

  useEffect(() => {
    if (!needsPage || pageError || isFetchingPage.current || deck.status !== 'ready') return
    isFetchingPage.current = true
    const ids = deck.order.slice(deck.loaded, deck.loaded + CARD_PAGE_SIZE)
    parseResponse(
      client.api.v1.cards[':setId'].batch.$post({ param: { setId }, json: { wordIds: ids } }),
    )
      .then((response) => {
        const cards = byId(response.cards)
        const missing = new Set(ids.filter((id) => !cards[id]))
        setDeck((current) =>
          current.status !== 'ready'
            ? current
            : {
                status: 'ready',
                order: current.order.filter((id) => !missing.has(id)),
                cards: { ...current.cards, ...cards },
                loaded: current.loaded + ids.length - missing.size,
              },
        )
      })
      .catch(() => setPageError(true))
      .finally(() => {
        isFetchingPage.current = false
      })
  }, [needsPage, pageError, deck, setId])

  const record = useCallback(
    async (wordId: string, remembered: boolean): Promise<string[] | null> => {
      for (let retry = 0; ; retry++) {
        try {
          const result = await parseResponse(
            client.api.v1.cards[':setId'].swipe.$post({
              param: { setId },
              json: { wordId, remembered },
            }),
          )
          hasRecorded.current = true
          return result.reviewLogIds
        } catch (error) {
          const delay = RATE_LIMIT_DELAYS[retry]
          if (errorStatus(error) !== 429 || delay === undefined) {
            toast.show({
              id: 'swipe',
              tone: 'danger',
              message: '記録できませんでした。通信環境を確認してください',
            })
            return null
          }
          await wait(delay)
        }
      }
    },
    [setId, toast],
  )

  /** 今の札を「覚えた / まだ」にして次へ進む。 */
  const swipe = useCallback(
    (wordId: string, remembered: boolean) => {
      const logIds = queue.current.then(() => record(wordId, remembered))
      queue.current = logIds
      setHistory((current) => [...current, { wordId, remembered, logIds }])
      setIndex((current) => current + 1)
    },
    [record],
  )

  /** 直前の1枚を戻す。戻した記録を返す。 */
  const undo = useCallback((): Swipe | null => {
    const last = history[history.length - 1]
    if (!last) return null
    setHistory(history.slice(0, -1))
    setIndex((current) => current - 1)
    queue.current = queue.current.then(async () => {
      const reviewLogIds = await last.logIds
      if (!reviewLogIds?.length) return
      try {
        await parseResponse(
          client.api.v1.cards[':setId'].undo.$post({ param: { setId }, json: { reviewLogIds } }),
        )
      } catch (error) {
        toast.show({
          id: 'undo',
          tone: 'danger',
          message:
            errorStatus(error) === 409
              ? 'ほかで学習した記録があるため、取り消せませんでした'
              : '取り消しを記録できませんでした',
        })
      }
    })
    return last
  }, [history, setId, toast])

  /** 編集して戻ったときに、その札だけ取り直す。 */
  const refreshCard = useCallback(
    async (wordId: string) => {
      try {
        const response = await parseResponse(
          client.api.v1.cards[':setId'].batch.$post({
            param: { setId },
            json: { wordIds: [wordId] },
          }),
        )
        const [card] = response.cards
        if (!card) return
        setDeck((current) =>
          current.status === 'ready'
            ? { ...current, cards: { ...current.cards, [wordId]: card } }
            : current,
        )
      } catch {
        // 取り直せなくても、手元の内容でめくり続ける
      }
    },
    [setId],
  )

  // 閉じるときに、覚え具合が変わった画面を取り直させる
  useEffect(
    () => () => {
      void queue.current.then(() => {
        if (hasRecorded.current) void queryClient.invalidateQueries()
      })
    },
    [queryClient],
  )

  return {
    deck,
    index,
    history,
    swipe,
    undo,
    refreshCard,
    retry: () => setAttempt((current) => current + 1),
    pageError,
    retryPage: () => setPageError(false),
  }
}
