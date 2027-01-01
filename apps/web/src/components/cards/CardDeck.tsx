import type { Card, QuizDirection } from '@hudeato/schema'
import { motion, useMotionValue, useTransform } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LuArrowLeftRight, LuCheck, LuRotateCcw, LuUndo2, LuVolume2, LuVolumeX } from 'react-icons/lu'
import { QuickEditDialog, type QuickEditTarget, type WordEdit } from '~/components/study/QuickEditDialog'
import { StudyHeader } from '~/components/study/StudyHeader'
import { Button } from '~/components/ui/Button'
import { IconButton } from '~/components/ui/IconButton'
import { Kbd } from '~/components/ui/Kbd'
import { Sheet } from '~/components/ui/Sheet'
import { Skeleton } from '~/components/ui/Skeleton'
import { useCardAudioEnabled } from '~/hooks/cards/use-card-audio'
import { useHotkeys } from '~/hooks/use-hotkeys'
import { useTtsPlayer } from '~/hooks/use-tts'
import { haptic } from '~/lib/haptic'
import { CardFace } from './CardFace'
import { sideTexts, speechText, type CardSide } from './card-text'
import { BUTTON_VELOCITY, type Side } from './swipe'
import { SwipeCard } from './SwipeCard'

// 次の紙が上がってくるのを待ってから読み上げる
const AUTO_SPEAK_DELAY_MS = 250

interface Fling {
    side: Side
    velocity: number
    /** 飛んでいく間は、払ったときの面を見せたままにする */
    flipped: boolean
}

const without = (flings: Record<string, Fling>, wordId: string) =>
    Object.fromEntries(Object.entries(flings).filter(([key]) => key !== wordId))

export interface Rating {
    wordId: string
    remembered: boolean
}

export function CardDeck({
    wordSetId,
    cards,
    total,
    index,
    ratings,
    direction,
    onToggleDirection,
    onRate,
    onUndo,
    onQuit,
    onEdited,
    onEmptied,
    loadError,
    onReload,
}: {
    wordSetId: string
    /** 中身が届いているぶん。続きは裏で足される */
    cards: Card[]
    total: number
    /** いちばん上の紙 */
    index: number
    ratings: Rating[]
    direction: QuizDirection
    onToggleDirection: () => void
    onRate: (card: Card, remembered: boolean) => void
    /** 直前の1枚を戻す。戻した評価を返す */
    onUndo: () => Rating | null
    onQuit: () => void
    onEdited: (edit: WordEdit) => void
    /** めくり終えて、最後の紙も画面を出た */
    onEmptied: () => void
    loadError: boolean
    onReload: () => void
}) {
    const card = cards[index]
    const [flipped, setFlipped] = useState(false)
    const [flings, setFlings] = useState<Record<string, Fling>>({})
    const [returned, setReturned] = useState<{ wordId: string; side: Side } | null>(null)
    const [editTarget, setEditTarget] = useState<QuickEditTarget | null>(null)
    const [readingAll, setReadingAll] = useState<CardSide | null>(null)
    const pull = useMotionValue(0)
    const { enabled: audioEnabled, toggle: toggleAudio } = useCardAudioEnabled()
    const { play, stop, prefetch } = useTtsPlayer()
    // 連打で同じ紙を2回評価しないよう、描画を待たずに進める位置
    const indexRef = useRef(index)
    indexRef.current = index

    const speak = (side: CardSide) => {
        if (card) void play(speechText(card, direction, side))
    }

    useLayoutEffect(() => {
        pull.set(0)
    }, [index, pull])

    // 紙が上に来たら読み上げる。次の紙の音は先に取っておく
    useEffect(() => {
        if (!audioEnabled || !card) return
        const timer = setTimeout(() => void play(speechText(card, direction, 'front')), AUTO_SPEAK_DELAY_MS)
        const next = cards[index + 1]
        if (next) prefetch(speechText(next, direction, 'front'))
        return () => {
            clearTimeout(timer)
            stop()
        }
        // 紙が替わったときだけ鳴らす
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [card?.wordId, direction, audioEnabled])

    const flip = () => {
        const next = !flipped
        setFlipped(next)
        if (audioEnabled) speak(next ? 'back' : 'front')
    }

    const rate = (side: Side, velocity: number) => {
        const current = cards[indexRef.current]
        if (!current) return
        indexRef.current += 1
        stop()
        haptic('medium')
        setFlipped(false)
        setReturned(null)
        setFlings((previous) => ({ ...previous, [current.wordId]: { side, velocity, flipped } }))
        onRate(current, side === 1)
    }
    const send = (side: Side) => rate(side, side * BUTTON_VELOCITY)

    const undo = () => {
        const undone = onUndo()
        if (!undone) return
        stop()
        haptic('light')
        setFlipped(false)
        setFlings((previous) => without(previous, undone.wordId))
        setReturned({ wordId: undone.wordId, side: undone.remembered ? 1 : -1 })
    }

    const isFlying = Object.keys(flings).length > 0
    const isEmptied = index >= total && !isFlying
    useEffect(() => {
        if (isEmptied) onEmptied()
    }, [isEmptied, onEmptied])

    const edit = () => {
        if (!card) return
        stop()
        setEditTarget({ wordId: card.wordId, meaningId: card.meanings[0].id })
    }

    useHotkeys({
        arrowleft: () => send(-1),
        arrowright: () => send(1),
        space: flip,
        enter: flip,
        z: undo,
        e: edit,
        escape: onQuit,
    })

    // 送り出した紙は飛び終わるまで、いまの紙と下の紙は続けて描く
    const onTable = cards
        .map((item, position) => ({ item, position }))
        .filter(({ item, position }) => position === index || position === index + 1 || (position < index && flings[item.wordId]))

    const knownCount = ratings.filter((rating) => rating.remembered).length

    return (
        <div className="-mx-4 flex h-[calc(100dvh_-_var(--immersive-pad-top)_-_var(--immersive-pad-bottom))] flex-col gap-4 overflow-x-clip px-4 lg:-mx-10 lg:px-10">
            <div className="mx-auto w-full lg:max-w-[46rem]">
                <StudyHeader
                    closeLabel="単語帳を閉じる"
                    onClose={onQuit}
                    done={Math.min(index, total)}
                    position={Math.min(index + 1, total)}
                    total={total}
                    unit="枚"
                    actions={
                        <>
                            <IconButton
                                label={direction === 'wordToMeaning' ? '意味を表にする' : '言葉を表にする'}
                                icon={<LuArrowLeftRight />}
                                onClick={() => {
                                    setFlipped(false)
                                    onToggleDirection()
                                }}
                            />
                            <IconButton
                                label={audioEnabled ? '発音の自動再生を切る' : '発音の自動再生を入れる'}
                                aria-pressed={audioEnabled}
                                icon={audioEnabled ? <LuVolume2 /> : <LuVolumeX />}
                                onClick={() => {
                                    if (audioEnabled) stop()
                                    toggleAudio()
                                }}
                            />
                        </>
                    }
                />
            </div>

            {/* 広い画面では紙と操作を離さず、ひとまとまりで中央に置く */}
            <div className="flex min-h-0 flex-1 flex-col gap-4 lg:justify-center lg:gap-10">
                <div className="flex min-h-0 flex-1 items-center justify-center lg:flex-[0_1_28rem]">
                    <div className="relative h-full max-h-[34rem] w-full lg:max-h-[28rem] lg:max-w-[34rem]">
                        {onTable.map(({ item, position }) => (
                            <SwipeCard
                                key={item.wordId}
                                role={position === index ? 'top' : position > index ? 'under' : 'leaving'}
                                zIndex={total - position}
                                pull={pull}
                                fling={flings[item.wordId]}
                                returnFrom={returned?.wordId === item.wordId ? returned.side : undefined}
                                flipped={position === index ? flipped : (flings[item.wordId]?.flipped ?? false)}
                                onFlip={flip}
                                onCommit={rate}
                                onExited={() => setFlings((previous) => without(previous, item.wordId))}
                                front={
                                    <CardFace
                                        card={item}
                                        direction={direction}
                                        side="front"
                                        onSpeak={() => speak('front')}
                                        onEdit={edit}
                                        onReadAll={() => setReadingAll('front')}
                                    />
                                }
                                back={
                                    <CardFace
                                        card={item}
                                        direction={direction}
                                        side="back"
                                        onSpeak={() => speak('back')}
                                        onEdit={edit}
                                        onReadAll={() => setReadingAll('back')}
                                    />
                                }
                            />
                        ))}
                        {!card && index < total && (
                            // 続きが届く前にめくり終えたとき
                            <div className="absolute inset-0 flex flex-col">
                                {loadError ? (
                                    <div className="m-auto flex flex-col items-center gap-3 text-center">
                                        <p role="alert" className="text-sm text-ink">
                                            続きのカードを読み込めませんでした
                                        </p>
                                        <Button onClick={onReload}>もう一度読み込む</Button>
                                    </div>
                                ) : (
                                    <Skeleton className="h-full rounded-card" />
                                )}
                            </div>
                        )}
                        {card && (
                            <p role="status" className="sr-only">
                                {sideTexts(card, direction, flipped ? 'back' : 'front').join('、')}
                            </p>
                        )}
                    </div>
                </div>

                <DeckControls
                    pull={pull}
                    knownCount={knownCount}
                    againCount={ratings.length - knownCount}
                    canRate={!!card}
                    canUndo={ratings.length > 0}
                    onSend={send}
                    onUndo={undo}
                />
            </div>

            <Sheet
                open={readingAll !== null}
                onClose={() => setReadingAll(null)}
                title="全文"
                hideTitle
            >
                <div className="space-y-4 pb-4 pt-2">
                    {card &&
                        readingAll &&
                        sideTexts(card, direction, readingAll).map((text, position) => (
                            <p key={position} className="break-words text-[1.15rem] leading-relaxed text-ink">
                                {text}
                            </p>
                        ))}
                </div>
            </Sheet>
            <QuickEditDialog
                wordSetId={wordSetId}
                target={editTarget}
                onClose={() => setEditTarget(null)}
                onSaved={onEdited}
            />
        </div>
    )
}

// 下の操作。左端が「戻す」、残りの2つは紙を送る向きと同じ並び
function DeckControls({
    pull,
    knownCount,
    againCount,
    canRate,
    canUndo,
    onSend,
    onUndo,
}: {
    pull: ReturnType<typeof useMotionValue<number>>
    knownCount: number
    againCount: number
    canRate: boolean
    canUndo: boolean
    onSend: (side: Side) => void
    onUndo: () => void
}) {
    // 紙を引いている向きのボタンが、指に合わせて少し大きくなる
    const againScale = useTransform(pull, [-1, 0], [1.04, 1], { clamp: true })
    const knownScale = useTransform(pull, [0, 1], [1, 1.04], { clamp: true })
    // 押したあとも Space が「裏返す」のままになるよう、マウスではフォーカスを移さない
    const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault()

    return (
        <div className="mx-auto flex w-full shrink-0 items-center gap-3 lg:max-w-[34rem]">
            <div className="relative shrink-0">
                <IconButton
                    label="直前の1枚を戻す"
                    size="lg"
                    variant="secondary"
                    icon={<LuUndo2 />}
                    disabled={!canUndo}
                    onClick={onUndo}
                    onMouseDown={keepFocus}
                />
                <Kbd className="pointer-events-none absolute -right-1 -top-1">Z</Kbd>
            </div>
            <motion.div style={{ scale: againScale }} className="min-w-0 flex-1">
                <Button variant="secondary" size="lg" block disabled={!canRate} onClick={() => onSend(-1)} onMouseDown={keepFocus} haptic={false}>
                    <LuRotateCcw aria-hidden className="text-danger" />
                    まだ
                    <span className="text-[13px] tabular-nums text-ink-muted">{againCount}</span>
                    <Kbd combo="arrowleft" />
                </Button>
            </motion.div>
            <motion.div style={{ scale: knownScale }} className="min-w-0 flex-1">
                <Button variant="secondary" size="lg" block disabled={!canRate} onClick={() => onSend(1)} onMouseDown={keepFocus} haptic={false}>
                    <LuCheck aria-hidden className="text-success" />
                    覚えた
                    <span className="text-[13px] tabular-nums text-ink-muted">{knownCount}</span>
                    <Kbd combo="arrowright" />
                </Button>
            </motion.div>
        </div>
    )
}
