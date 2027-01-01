import type { Card } from '@hudeato/schema'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CardDeck, type Rating } from '~/components/cards/CardDeck'
import { CardResult } from '~/components/cards/CardResult'
import { useCapture } from '~/components/shell/capture-context'
import { PageContainer } from '~/components/shell/Page'
import type { WordEdit } from '~/components/study/QuickEditDialog'
import { Button } from '~/components/ui/Button'
import { EmptyState } from '~/components/ui/EmptyState'
import { ErrorState } from '~/components/ui/ErrorState'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { CARD_PAGE_SIZE, fetchCardDeck, fetchCardsByIds } from '~/hooks/use-cards'
import { useIsDesktop } from '~/hooks/use-media-query'
import { useOnline } from '~/hooks/use-online'
import { useStudyRecorder } from '~/hooks/use-study'
import { useContentContext } from '~/lib/content-context'
import { studySettings, updateStudySettings, useStudySettings } from '~/lib/study/settings'

export const Route = createFileRoute('/_content/cards')({
    ssr: false,
    // review は「今日の復習」から始めたとき
    validateSearch: (search: Record<string, unknown>): { review?: boolean } =>
        search.review === true ? { review: true } : {},
    component: CardsRoute,
})

// 手元の残りがこの枚数を切ったら、続きのカードを先に取りに行く
const PREFETCH_REMAINING = 20

function CardsRoute() {
    const { selectedWordSetId, isWordSetsLoading, openCreateSet } = useContentContext()

    if (!selectedWordSetId) {
        return isWordSetsLoading ? (
            <DeckSkeleton />
        ) : (
            <EmptyState
                headingLevel="h1"
                title="まだセットがありません"
                description="セットを作って言葉を集めると、単語帳でめくれます。"
                action={<Button onClick={openCreateSet}>セットを作る</Button>}
                className="pt-20"
            />
        )
    }

    // セットを切り替えたら、デッキを作り直す
    return <CardRun key={selectedWordSetId} wordSetId={selectedWordSetId} />
}

interface Deck {
    id: number
    cards: Card[]
    /** デッキ全体の出題順。中身はここから少しずつ取る */
    wordIds: string[]
    /** 中身を取りに行った件数 */
    requested: number
    total: number
}

interface Swipe extends Rating {
    /** 送信箱の記録。戻すときに使う */
    entryId: string
}

type Status = 'loading' | 'error' | 'empty' | 'ready'

function CardRun({ wordSetId }: { wordSetId: string }) {
    const { setImmersive } = useContentContext()
    const navigate = useNavigate()
    const recorder = useStudyRecorder()
    const { openCapture } = useCapture()
    const isDesktop = useIsDesktop()
    const isOnline = useOnline()
    const { direction } = useStudySettings().cards
    const { review: isReview = false } = Route.useSearch()

    const [status, setStatus] = useState<Status>('loading')
    const [deck, setDeck] = useState<Deck>({ id: 0, cards: [], wordIds: [], requested: 0, total: 0 })
    const [swipes, setSwipes] = useState<Swipe[]>([])
    const [isFinished, setFinished] = useState(false)
    const [hasMoreError, setMoreError] = useState(false)
    // 連打しても取りこぼさないよう、描画を待たずに読む控え
    const swipesRef = useRef<Swipe[]>([])
    const requestRef = useRef(0)
    const loadingMoreRef = useRef<number | null>(null)
    const index = swipes.length

    const begin = (next: Deck) => {
        swipesRef.current = []
        setSwipes([])
        setFinished(false)
        setMoreError(false)
        setDeck(next)
        setStatus('ready')
    }

    const load = useCallback(async () => {
        const request = ++requestRef.current
        setStatus('loading')
        try {
            // 直前のめくりが届く前に取ると、覚えた言葉がまた出る
            await recorder.settled()
            // 覚えた言葉も復習の日が来るので、復習から始めたときは絞らない
            const data = await fetchCardDeck(wordSetId, isReview ? 'all' : studySettings().cards.scope)
            if (request !== requestRef.current) return
            const requested = Math.min(CARD_PAGE_SIZE, data.wordIds.length)
            if (data.cards.length === 0) {
                setStatus('empty')
                return
            }
            begin({
                id: request,
                cards: data.cards,
                wordIds: data.wordIds,
                requested,
                // 先頭ぶんのうちカードにならなかったものは、全体の枚数から引く
                total: data.wordIds.length - (requested - data.cards.length),
            })
        } catch (error) {
            if (request !== requestRef.current) return
            console.error('単語帳を読み込めませんでした:', error)
            setStatus('error')
        }
    }, [wordSetId, isReview, recorder])

    useEffect(() => {
        void load()
        return () => {
            requestRef.current += 1
        }
    }, [load])

    useEffect(() => {
        if (status !== 'error') return
        window.addEventListener('online', load)
        return () => window.removeEventListener('online', load)
    }, [status, load])

    const loadMore = useCallback(async () => {
        const { id, wordIds, requested } = deck
        const page = wordIds.slice(requested, requested + CARD_PAGE_SIZE)
        if (page.length === 0 || loadingMoreRef.current === id) return
        loadingMoreRef.current = id
        setMoreError(false)
        try {
            const cards = await fetchCardsByIds(wordSetId, page)
            setDeck((current) =>
                current.id === id
                    ? {
                          ...current,
                          cards: [...current.cards, ...cards],
                          requested: requested + page.length,
                          total: current.total - (page.length - cards.length),
                      }
                    : current,
            )
        } catch (error) {
            console.error('カードの続きの取得に失敗しました:', error)
            setMoreError(true)
        } finally {
            loadingMoreRef.current = null
        }
    }, [deck, wordSetId])

    // 残りが少なくなったら続きを先に取る。失敗したら、次にめくったときか押し直しで取り直す
    useEffect(() => {
        if (status === 'ready' && deck.cards.length - index <= PREFETCH_REMAINING) void loadMore()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status, index, deck.requested, deck.id])

    const isImmersive = status === 'loading' || (status === 'ready' && (!isFinished || !isDesktop))
    useEffect(() => {
        setImmersive(isImmersive)
        return () => setImmersive(false)
    }, [isImmersive, setImmersive])

    const backToStudy = () => void navigate({ to: '/study' })

    const rate = (card: Card, remembered: boolean) => {
        const entryId = recorder.record({
            kind: 'swipe',
            setId: wordSetId,
            body: { wordId: card.wordId, remembered },
        })
        swipesRef.current = [...swipesRef.current, { wordId: card.wordId, remembered, entryId }]
        setSwipes(swipesRef.current)
    }

    const undo = (): Rating | null => {
        const last = swipesRef.current.at(-1)
        if (!last) return null
        // まだ送っていなければ取り下げるだけ。送っていれば、取り消しを続けて送る
        if (!recorder.cancel(last.entryId)) {
            recorder.record({
                kind: 'undo',
                setId: wordSetId,
                swipe: { wordId: last.wordId, remembered: last.remembered },
                swipeEntryId: last.entryId,
            })
        }
        swipesRef.current = swipesRef.current.slice(0, -1)
        setSwipes(swipesRef.current)
        setFinished(false)
        return last
    }

    const finish = useCallback(() => setFinished(true), [])

    const applyEdit = ({ wordId, meaningId, text, meaning }: WordEdit) =>
        setDeck((current) => ({
            ...current,
            cards: current.cards.map((card) =>
                card.wordId === wordId
                    ? {
                          ...card,
                          text,
                          meanings: card.meanings.map((item) =>
                              item.id === meaningId ? { ...item, meaning } : item,
                          ),
                      }
                    : card,
            ),
        }))

    if (status === 'loading') return <DeckSkeleton />

    if (status === 'error') {
        return (
            <ErrorState
                headingLevel="h1"
                title={isOnline ? '単語帳を読み込めませんでした' : 'オフラインです'}
                description={
                    isOnline ? '通信環境を確認して、もう一度お試しください。' : 'つながると、単語帳をめくれます。'
                }
                onRetry={() => void load()}
                secondaryAction={
                    <Button variant="ghost" onClick={backToStudy}>
                        学習に戻る
                    </Button>
                }
                className="pt-24"
            />
        )
    }

    if (status === 'empty') {
        const isNarrowed = !isReview && studySettings().cards.scope === 'unmastered'
        return (
            <EmptyState
                headingLevel="h1"
                title={isNarrowed ? 'まだ覚えていない言葉は、残っていません' : 'めくる言葉が、まだありません'}
                description={
                    isNarrowed
                        ? 'すべての言葉をめくると、覚えた言葉も確かめられます。'
                        : '意味の入った言葉を集めると、ここでめくれます。'
                }
                action={
                    isNarrowed ? (
                        <Button
                            onClick={() => {
                                updateStudySettings('cards', { scope: 'all' })
                                void load()
                            }}
                        >
                            すべての言葉をめくる
                        </Button>
                    ) : (
                        <Button onClick={() => openCapture()}>言葉を集める</Button>
                    )
                }
                secondaryAction={
                    <Button variant="ghost" onClick={backToStudy}>
                        学習に戻る
                    </Button>
                }
                className="pt-24"
            />
        )
    }

    if (isFinished) {
        const missedIds = new Set(swipes.filter((swipe) => !swipe.remembered).map((swipe) => swipe.wordId))
        const missed = deck.cards.filter((card) => missedIds.has(card.wordId))
        return (
            <PageContainer>
                <CardResult
                    wordSetId={wordSetId}
                    total={swipes.length}
                    missed={missed}
                    onRetry={() =>
                        begin({
                            id: ++requestRef.current,
                            cards: missed,
                            wordIds: [],
                            requested: 0,
                            total: missed.length,
                        })
                    }
                    onRestart={() => void load()}
                    onUndo={() => void undo()}
                    onBack={backToStudy}
                />
            </PageContainer>
        )
    }

    return (
        <CardDeck
            key={deck.id}
            wordSetId={wordSetId}
            cards={deck.cards}
            total={deck.total}
            index={index}
            ratings={swipes}
            direction={direction}
            onToggleDirection={() =>
                updateStudySettings('cards', {
                    direction: direction === 'wordToMeaning' ? 'meaningToWord' : 'wordToMeaning',
                })
            }
            onRate={rate}
            onUndo={undo}
            onQuit={backToStudy}
            onEdited={applyEdit}
            onEmptied={finish}
            loadError={hasMoreError}
            onReload={() => void loadMore()}
        />
    )
}

function DeckSkeleton() {
    return (
        <SkeletonRegion
            label="カードを用意しています"
            className="flex h-[calc(100dvh_-_var(--immersive-pad-top)_-_var(--immersive-pad-bottom))] flex-col gap-4"
        >
            <Skeleton className="mx-auto h-11 w-full shrink-0 lg:max-w-[46rem]" />
            <div className="flex min-h-0 flex-1 flex-col gap-4 lg:justify-center lg:gap-10">
                <div className="flex min-h-0 flex-1 items-center justify-center lg:flex-[0_1_28rem]">
                    <Skeleton className="h-full max-h-[34rem] w-full rounded-card lg:max-h-[28rem] lg:max-w-[34rem]" />
                </div>
                <Skeleton className="mx-auto h-13 w-full shrink-0 rounded-full lg:max-w-[34rem]" />
            </div>
        </SkeletonRegion>
    )
}
