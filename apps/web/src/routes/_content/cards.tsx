import { createFileRoute } from '@tanstack/react-router'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { CardConfigScreen } from '~/components/cards/CardConfigScreen'
import { CardDeckScreen } from '~/components/cards/CardDeckScreen'
import { CardResultScreen } from '~/components/cards/CardResultScreen'
import { WordEntryDrawer } from '~/components/WordEntryDrawer'
import {
    useCardDeck,
    useInvalidateAfterCards,
    useIsSwipePending,
    useRefetchCard,
    useSwipeCard,
} from '~/hooks/use-cards'
import { useContentContext } from '~/lib/content-context'
import { haptic } from '~/lib/haptic'
import type { Card, CardDirection, CardScope } from '~/types'

export const Route = createFileRoute('/_content/cards')({
    ssr: false,
    component: CardsPage,
})

// 1ルート内ステートマシン（config → playing → result）。URLには載せない（quiz.tsx と同じ流儀）。
type CardPhase = 'config' | 'playing' | 'result'

function CardsPage() {
    const { selectedWordSetId, setImmersive } = useContentContext()
    const invalidateAfterCards = useInvalidateAfterCards()

    const [phase, setPhase] = useState<CardPhase>('config')
    const [scope, setScope] = useState<CardScope>('all')
    // 出題方向は表示上の切り替え（カード画面のヘッダーで変更する）
    const [direction, setDirection] = useState<CardDirection>('wordToMeaning')
    // 「始める」を押してからデッキを取りに行く（開始画面を開いただけでは取得しない）
    const [isDeckRequested, setIsDeckRequested] = useState(false)

    // 学習中のデッキ。取得結果をこのstateに固定し、楽観更新やキャッシュの
    // 無効化で手元のカードが入れ替わらないようにする。
    const [deck, setDeck] = useState<Card[]>([])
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
    const refetchCard = useRefetchCard(selectedWordSetId ?? '', scope)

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
        startSession(deckData.cards)
        // 取り直したデッキの到着だけをトリガーにする
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [deckData, isDeckRequested, isFetching, isSwipePending])

    const startSession = (cards: Card[]) => {
        setDeck(cards)
        setCurrentIndex(0)
        setMasteredWords(new Set())
        setUnstudiedWords(new Set())
        setPhase('playing')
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

        if (currentIndex + 1 < deck.length) {
            setCurrentIndex((index) => index + 1)
            return
        }

        // セッション終了: isRemembered/isMastered が変わるため一覧・ダッシュボードを更新
        if (selectedWordSetId) invalidateAfterCards(selectedWordSetId)
        setPhase('result')
    }

    const handleQuit = () => {
        haptic('light')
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
            const fresh = await refetchCard(wordId)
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
        return (
            <div className="pt-24 text-center">
                <p className="text-sm text-black/45">単語セットを追加してください</p>
            </div>
        )
    }

    return (
        <>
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
                {phase === 'playing' && (
                    <PhaseTransition key="playing">
                        <CardDeckScreen
                            cards={deck}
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
                            totalCount={deck.length}
                            masteredCount={masteredWords.size}
                            onRestart={() => requestDeck(scope)}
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
        </>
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
