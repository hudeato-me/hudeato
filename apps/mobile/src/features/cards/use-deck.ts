// 単語帳の束。順番・中身・何枚目かと、記録の送信を持つ。
import { CARD_PAGE_SIZE, type Card, type StudyScope } from '@hudeato/schema'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useStudySession } from '~/features/study/StudyRecordsProvider'
import { meaningText } from '~/features/words/meaning-text'
import { client, errorStatus, parseResponse } from '~/lib/api-client'

const FIRST_PAGE = 30
// 残りがこれを切ったら、続きを先に取っておく
const PREFETCH_REMAINING = 20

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
  /** 取り消すときに指す記録 */
  recordId: string
}

// 意味が空の札はめくらない
const byId = (cards: Card[]) =>
  Object.fromEntries(
    cards.flatMap((card) => {
      const meanings = card.meanings.filter((meaning) => meaningText(meaning.meaning))
      return meanings.length ? [[card.wordId, { ...card, meanings }]] : []
    }),
  )

/** replay を渡すと、取り直さずにその札だけで束を作る。 */
export function useDeck(setId: string, scope: StudyScope, replay: Card[] | null) {
  const records = useStudySession()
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

  /** 今の札を「覚えた / まだ」にして次へ進む。記録は裏で、指で操作した順に送る。 */
  const swipe = useCallback(
    (wordId: string, remembered: boolean) => {
      const recordId = records.swipe(setId, { wordId, remembered })
      setHistory((current) => [...current, { wordId, remembered, recordId }])
      setIndex((current) => current + 1)
    },
    [records, setId],
  )

  /** 直前の1枚を戻す。戻した記録を返す。 */
  const undo = useCallback((): Swipe | null => {
    const last = history[history.length - 1]
    if (!last) return null
    setHistory(history.slice(0, -1))
    setIndex((current) => current - 1)
    records.undo(setId, last.recordId)
    return last
  }, [history, records, setId])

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
        const card = byId(response.cards)[wordId]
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
