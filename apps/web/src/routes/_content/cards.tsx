import { createFileRoute } from '@tanstack/react-router'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CardConfigScreen } from '~/components/cards/CardConfigScreen'
import { CardDeckScreen } from '~/components/cards/CardDeckScreen'
import { CardResultScreen } from '~/components/cards/CardResultScreen'
import { WordEntryDrawer } from '~/components/WordEntryDrawer'
import { PageContainer, PageHeader } from '~/components/shell/Page'
import { Button } from '~/components/ui/Button'
import { EmptyState } from '~/components/ui/EmptyState'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import {
    CARD_PAGE_SIZE,
    fetchCardsByIds,
    refetchCard,
    useCardDeck,
    useInvalidateAfterCards,
    useIsSwipePending,
    useSwipeCard,
} from '~/hooks/use-cards'
import { useContentContext } from '~/lib/content-context'
import { haptic } from '~/lib/haptic'
import type { Card, CardDirection, CardScope, CardsResponse } from '~/types'

export const Route = createFileRoute('/_content/cards')({
    ssr: false,
    component: CardsPage,
})

// 残りがこの枚数を切ったら、続きのカードを先に取りに行く
const PREFETCH_REMAINING = 20

// 1ルート内ステートマシン（config → playing → result）。URLには載せない（quiz.tsx と同じ流儀）。
type CardPhase = 'config' | 'playing' | 'result'

function CardsPage() {
    const { selectedWordSetId, setImmersive, isWordSetsLoading, openCreateSet } = useContentContext()
    const invalidateAfterCards = useInvalidateAfterCards()

    const [phase, setPhase] = useState<CardPhase>('config')
    const [scope, setScope] = useState<CardScope>('all')
    // 出題方向は表示上の切り替え（カード画面のヘッダーで変更する）
    const [direction, setDirection] = useState<CardDirection>('wordToMeaning')
    // 「始める」を押してからデッキを取りに行く（開始画面を開いただけでは取得しない）
    const [isDeckRequested, setIsDeckRequested] = useState(false)

    // 学習中のデッキ（中身を取得済みのぶん）。取得結果をこのstateに固定し、楽観更新や
    // キャッシュの無効化で手元のカードが入れ替わらないようにする。
    // セットの言葉は全部めくるが、中身は CARD_PAGE_SIZE 枚ずつ、めくっている裏で足していく。
    const [deck, setDeck] = useState<Card[]>([])
    // デッキ全体の枚数（まだ中身を取っていないぶんも含む）
    const [totalCount, setTotalCount] = useState(0)
    const [isLoadingMore, setIsLoadingMore] = useState(false)
    const [hasLoadMoreError, setHasLoadMoreError] = useState(false)
    // 続きが届いた回数。届いた続きが0枚でも次の先読みを判定し直すために数える
    const [loadedPageCount, setLoadedPageCount] = useState(0)
    // デッキ全体の出題順（開始時に固定）と、そのうち中身を取りに行った件数
    const deckWordIdsRef = useRef<string[]>([])
    const requestedCountRef = useRef(0)
    // 続きを取得中かどうか。isLoadingMore は次の描画まで変わらないので、
    // 同じタイミングで動く終了判定が取得の開始を見落とさないよう ref でも持つ
    const isLoadingMoreRef = useRef(false)
    // 開始・終了のたびに進める番号。前のセッションの取得結果を捨てるために使う。
    const sessionRef = useRef(0)
    const [currentIndex, setCurrentIndex] = useState(0)
    // 評価済みの単語ID。同じ単語を重複してカウントしない（Setで持つ）。
    const [masteredWords, setMasteredWords] = useState<Set<string>>(new Set())
    const [unstudiedWords, setUnstudiedWords] = useState<Set<string>>(new Set())
    const [emptyState, setEmptyState] = useState<CardScope | null>(null)

    // 裏面から開く編集ドロワー
    const [editingWordId, setEditingWordId] = useState<string | null>(null)

    const isSwipePending = useIsSwipePending()
    const {
        data: deckData,
        isFetching,
        isError,
    } = useCardDeck(
        selectedWordSetId ?? '',
        scope,
        // 直前のスワイプがまだ送信中なら、記録が済むまで取得を待つ
        isDeckRequested && !isSwipePending && !!selectedWordSetId,
    )
    const { mutate: swipeCard } = useSwipeCard(selectedWordSetId ?? '', scope)

    // playingフェーズの間だけHeader/Footerを退場させる（没入モード）。
    // フェーズが変わった瞬間・アンマウント時には必ずOFFに戻す（クリーンアップ漏れ厳禁）。
    useEffect(() => {
        setImmersive(phase === 'playing')
        return () => setImmersive(false)
    }, [phase, setImmersive])

    // デッキが届いたら学習を開始する。0件なら開始画面のまま丁寧な空状態を出す。
    // 前回のデッキがキャッシュに残っていても、取り直しが終わるまでは始めない
    // （残っていたデッキで始めると、覚えた言葉がまた出てしまう）。
    useEffect(() => {
        if (!isDeckRequested || !deckData || isFetching || isSwipePending) return
        setIsDeckRequested(false)

        if (deckData.cards.length === 0) {
            setEmptyState(deckData.scope)
            setPhase('config')
            return
        }
        startSession(deckData)
        // 取り直したデッキの到着だけをトリガーにする
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [deckData, isDeckRequested, isFetching, isSwipePending])

    const startSession = (data: CardsResponse) => {
        sessionRef.current += 1
        deckWordIdsRef.current = data.wordIds
        // 最初の応答に中身が入っているのは先頭 CARD_PAGE_SIZE 件ぶん
        const requested = Math.min(CARD_PAGE_SIZE, data.wordIds.length)
        requestedCountRef.current = requested
        // 先頭ぶんのうちカードにならなかったものは、全体の枚数から引く
        setTotalCount(data.wordIds.length - (requested - data.cards.length))
        isLoadingMoreRef.current = false
        setIsLoadingMore(false)
        setHasLoadMoreError(false)
        setDeck(data.cards)
        setCurrentIndex(0)
        setMasteredWords(new Set())
        setUnstudiedWords(new Set())
        setPhase('playing')
    }

    // 続きのカードの中身を取りに行く。出題順は開始時に固定してあるので、
    // 途中でスワイプの記録が進んでも、飛びや重複は起きない。
    const loadMoreCards = async () => {
        if (!selectedWordSetId || isLoadingMoreRef.current) return
        const start = requestedCountRef.current
        const wordIds = deckWordIdsRef.current.slice(start, start + CARD_PAGE_SIZE)
        if (wordIds.length === 0) return

        const session = sessionRef.current
        requestedCountRef.current = start + wordIds.length
        isLoadingMoreRef.current = true
        setIsLoadingMore(true)
        setHasLoadMoreError(false)
        try {
            const cards = await fetchCardsByIds(selectedWordSetId, wordIds)
            if (session !== sessionRef.current) return
            setDeck((previous) => [...previous, ...cards])
            setLoadedPageCount((count) => count + 1)
            // カードにならなかった単語（意味が空になった・消えた）は全体の枚数から引く
            setTotalCount((count) => count - (wordIds.length - cards.length))
        } catch (error) {
            if (session !== sessionRef.current) return
            console.error('カードの続きの取得に失敗しました:', error)
            // 取り直せるように、取りに行った件数を元に戻す
            requestedCountRef.current = start
            setHasLoadMoreError(true)
        } finally {
            if (session === sessionRef.current) {
                isLoadingMoreRef.current = false
                setIsLoadingMore(false)
            }
        }
    }

    // 残りが少なくなったら続きを先に取る。失敗したあとは、次にカードを進めたとき
    // （または手元のカードが尽きて出る「もう一度読み込む」）で取り直す。
    useEffect(() => {
        if (phase !== 'playing' || isLoadingMore) return
        if (requestedCountRef.current >= deckWordIdsRef.current.length) return
        if (deck.length - currentIndex > PREFETCH_REMAINING) return
        void loadMoreCards()
        // カードを進めたとき・続きが届いたときだけ判定する。
        // 届いた続きが0枚（その間に言葉が消えた等）でもまだ先があれば次を取りに行けるよう、
        // 枚数ではなく届いた回数で見る。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phase, currentIndex, loadedPageCount])

    // 続きを待っている間に全体の枚数が減り、もうめくるカードが無いと分かった場合は終える
    useEffect(() => {
        if (phase !== 'playing' || isLoadingMore || hasLoadMoreError) return
        // 直前の先読みが、この判定と同じタイミングで最後の続きを取りに行った場合は待つ
        if (isLoadingMoreRef.current) return
        if (requestedCountRef.current < deckWordIdsRef.current.length) return
        if (currentIndex < deck.length) return
        finishSession()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phase, currentIndex, deck.length, isLoadingMore, hasLoadMoreError])

    const finishSession = () => {
        sessionRef.current += 1
        // セッション終了: isRemembered/isMastered が変わるため一覧・ダッシュボードを更新
        if (selectedWordSetId) invalidateAfterCards(selectedWordSetId)
        setPhase('result')
    }

    // デッキ取得をキックする。開始画面の「始める」・空状態からの切り替え・
    // 結果画面の「もう一周する」から共通で呼ばれる。
    const requestDeck = (targetScope: CardScope) => {
        if (!selectedWordSetId) return
        haptic('medium')
        setScope(targetScope)
        setEmptyState(null)
        setIsDeckRequested(true)
    }

    // 1枚評価したときの処理。記録はバックグラウンドに投げ、画面は待たせない。
    const handleEvaluate = (remembered: boolean) => {
        const card = deck[currentIndex]
        if (!card) return

        swipeCard({ wordId: card.wordId, remembered })

        const updater = (previous: Set<string>) => new Set(previous).add(card.wordId)
        if (remembered) {
            setMasteredWords(updater)
        } else {
            setUnstudiedWords(updater)
        }

        // まだ中身を取っていないカードが残っている間は、手元のぶんが尽きても進める
        // （続きが届くまでは待ちの表示になる）
        const hasMoreToLoad = requestedCountRef.current < deckWordIdsRef.current.length
        if (currentIndex + 1 < deck.length || hasMoreToLoad || isLoadingMore) {
            setCurrentIndex((index) => index + 1)
            return
        }

        finishSession()
    }

    const handleQuit = () => {
        haptic('light')
        sessionRef.current += 1
        if (selectedWordSetId) invalidateAfterCards(selectedWordSetId)
        setPhase('config')
    }

    // 編集ドロワーを閉じたとき。編集した単語だけを取り直して手元のデッキに差し替え、
    // 同じカードに留まったまま内容を最新にする（評価はまだ付けていないので進めない）。
    const handleCloseEdit = async () => {
        const wordId = editingWordId
        setEditingWordId(null)
        if (!wordId || !selectedWordSetId) return

        invalidateAfterCards(selectedWordSetId)
        try {
            const fresh = await refetchCard(selectedWordSetId, wordId)
            if (!fresh) return
            setDeck((cards) =>
                cards.map((card) => (card.wordId === wordId ? fresh : card)),
            )
        } catch (error) {
            // 取り直しに失敗しても学習は止めない（表示が編集前のまま残るだけ）
            console.error('カードの再取得に失敗しました:', error)
        }
    }

    if (!selectedWordSetId) {
        return isWordSetsLoading ? (
            <SkeletonRegion className="mx-auto max-w-[30rem] space-y-4">
                <Skeleton className="h-12 rounded-full" />
                <Skeleton className="h-13 rounded-full" />
            </SkeletonRegion>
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

    return (
        <PageContainer width="narrow">
            {phase === 'config' && <PageHeader title="単語帳" desktopOnly />}
            <AnimatePresence mode="wait">
                {phase === 'config' && (
                    <PhaseTransition key="config">
                        <CardConfigScreen
                            scope={scope}
                            onScopeChange={(value) => {
                                setScope(value)
                                setEmptyState(null)
                            }}
                            onStart={() => requestDeck(scope)}
                            isLoading={isFetching}
                            emptyState={emptyState}
                            onSwitchToAll={() => requestDeck('all')}
                            hasError={isError}
                        />
                    </PhaseTransition>
                )}
                {phase === 'playing' && !deck[currentIndex] && (
                    // 続きのカードが届く前に手元のぶんをめくり終えたときの待ち。
                    // 没入モードで Header/Footer が無いので、出口もここに置く。
                    <PhaseTransition key="loading-more">
                        <div className="min-h-[calc(100dvh_-_var(--immersive-pad-top)_-_var(--immersive-pad-bottom))] flex flex-col items-center justify-center gap-4 text-center">
                            {hasLoadMoreError ? (
                                <>
                                    <p className="text-sm text-ink-muted">続きのカードを読み込めませんでした</p>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            haptic('light')
                                            void loadMoreCards()
                                        }}
                                        className="h-12 px-6 rounded-full bg-ink text-white text-[14px] font-medium active:scale-[0.98] transition-transform"
                                    >
                                        もう一度読み込む
                                    </button>
                                </>
                            ) : (
                                <div className="flex items-center gap-2 text-sm text-ink-muted">
                                    <span
                                        className="inline-block h-4 w-4 rounded-full border-2 border-line-strong border-t-black/50 animate-spin"
                                        aria-hidden="true"
                                    />
                                    <span>続きのカードを準備中...</span>
                                </div>
                            )}
                            <button
                                type="button"
                                onClick={handleQuit}
                                className="h-12 px-6 rounded-full text-ink-muted text-[14px] font-medium active:scale-[0.98] transition-transform"
                            >
                                開始画面に戻る
                            </button>
                        </div>
                    </PhaseTransition>
                )}
                {phase === 'playing' && deck[currentIndex] && (
                    <PhaseTransition key="playing">
                        <CardDeckScreen
                            cards={deck}
                            totalCount={totalCount}
                            currentIndex={currentIndex}
                            direction={direction}
                            onDirectionChange={setDirection}
                            onEvaluate={handleEvaluate}
                            onEdit={setEditingWordId}
                            onQuit={handleQuit}
                            masteredCount={masteredWords.size}
                            unstudiedCount={unstudiedWords.size}
                            completedCount={currentIndex}
                            // 編集ドロワーを開いている間はカードのジェスチャを止める
                            disabled={editingWordId !== null}
                        />
                    </PhaseTransition>
                )}
                {phase === 'result' && (
                    <PhaseTransition key="result">
                        <CardResultScreen
                            totalCount={totalCount}
                            masteredCount={masteredWords.size}
                            onRestart={() => requestDeck(scope)}
                            onBack={() => setPhase('config')}
                            isLoading={isFetching}
                        />
                    </PhaseTransition>
                )}
            </AnimatePresence>

            <WordEntryDrawer
                isOpen={editingWordId !== null}
                onClose={handleCloseEdit}
                wordSetId={selectedWordSetId}
                existingWordId={editingWordId}
            />
        </PageContainer>
    )
}

// フェーズ切り替え時のトランジション（quiz.tsx と同じトーン）
function PhaseTransition({ children }: { children: ReactNode }) {
    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
        >
            {children}
        </motion.div>
    )
}
