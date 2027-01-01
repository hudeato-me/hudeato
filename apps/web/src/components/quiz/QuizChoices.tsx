import type { QuizChoiceOrigin } from '@hudeato/schema'
import { motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { LuCheck, LuPencil, LuX } from 'react-icons/lu'
import { BrushStroke } from '~/components/motion/BrushStroke'
import { Button } from '~/components/ui/Button'
import { IconButton } from '~/components/ui/IconButton'
import { Kbd } from '~/components/ui/Kbd'
import { Phrases } from '~/components/ui/Phrases'
import { HapticButton } from '~/components/ui/haptic'
import { useSlideSelect } from '~/hooks/use-slide-select'
import { cn } from '~/lib/cn'
import { DURATION, isKeyboardInput, SHAKE_X, useReducedMotion } from '~/lib/motion'

export interface QuizAnswer {
    /** 選んだ選択肢。わからない・時間切れは null */
    choiceIndex: number | null
    reason: 'chosen' | 'skipped' | 'timeout'
    correct: boolean
}

const SKIP = 'skip'

type ChoiceState = 'idle' | 'armed' | 'correct' | 'wrong' | 'rest'

// これより長い意味は、字を詰めて3行まで見せる
const LONG_CHOICE_LENGTH = 40

/** 4つの選択肢と「わからない」。答えたあとは同じ場所が答え合わせになる */
export function QuizChoices({
    choices,
    origins,
    correctIndex,
    answer,
    isWordChoices,
    onSelect,
    onNext,
    onEdit,
    onTarget,
    nextLabel,
}: {
    choices: string[]
    origins: QuizChoiceOrigin[]
    correctIndex: number
    answer: QuizAnswer | null
    /** 選択肢が集めた言葉そのものか */
    isWordChoices: boolean
    /** null は「わからない」 */
    onSelect: (choiceIndex: number | null) => void
    onNext: () => void
    onEdit: (origin: QuizChoiceOrigin) => void
    /** マウスやキーボードが乗っている選択肢（「直す」の対象） */
    onTarget: (choiceIndex: number | null) => void
    nextLabel: string
}) {
    const isRevealed = answer !== null
    const nextRef = useRef<HTMLButtonElement>(null)
    const slide = useSlideSelect({
        enabled: !isRevealed,
        onCommit: (choice) => onSelect(choice === SKIP ? null : Number(choice)),
    })

    // キーボードで答えたら「次へ」にフォーカスを置く（指やマウスでは輪を出さない）
    useEffect(() => {
        if (isRevealed && isKeyboardInput()) nextRef.current?.focus({ preventScroll: true })
    }, [isRevealed])

    const press = (choiceIndex: number | null) => {
        if (isRevealed || slide.isReleaseClick()) return
        onSelect(choiceIndex)
    }

    const stateOf = (index: number): ChoiceState => {
        if (!answer) return slide.armed === String(index) ? 'armed' : 'idle'
        if (index === correctIndex) return 'correct'
        return index === answer.choiceIndex ? 'wrong' : 'rest'
    }

    return (
        <div {...slide.handlers} className="flex touch-none select-none flex-col gap-2 [-webkit-touch-callout:none]">
            <div role="group" aria-label="選択肢" className="flex flex-col gap-2 [@media(max-height:700px)]:gap-1.5">
                {choices.map((choice, index) => (
                    <Choice
                        key={index}
                        index={index}
                        text={choice}
                        counterpart={origins[index]?.counterpart ?? ''}
                        state={stateOf(index)}
                        // 不正解のときは、首振りのあとに正解へ墨を入れる
                        delayed={answer?.choiceIndex !== null && answer?.correct === false}
                        isWord={isWordChoices}
                        onPress={() => press(index)}
                        onEdit={() => origins[index] && onEdit(origins[index])}
                        onTarget={onTarget}
                    />
                ))}
            </div>
            <div className="flex h-13 items-center justify-center">
                {isRevealed ? (
                    <Button ref={nextRef} size="lg" block onClick={onNext} >
                        {nextLabel}
                        <Kbd combo="space" inverse>
                            Space
                        </Kbd>
                    </Button>
                ) : (
                    <HapticButton
                        data-choice={SKIP}
                        onClick={() => press(null)}
                        className={cn(
                            'flex h-12 w-full items-center justify-center gap-2 rounded-card text-sm text-ink-muted transition-colors hover:bg-wash',
                            slide.armed === SKIP && 'bg-wash-strong text-ink',
                        )}
                    >
                        わからない
                        <Kbd>0</Kbd>
                    </HapticButton>
                )}
            </div>
        </div>
    )
}

const STATE_CLASS: Record<ChoiceState, string> = {
    idle: 'border-line-strong bg-paper-raised hover:border-ink/40 hover:bg-paper-sunken',
    // 指の下は遅れずに示す
    armed: 'scale-[0.98] border-ink bg-wash-strong transition-none motion-reduce:scale-100',
    correct: 'border-success bg-success-soft',
    wrong: 'border-danger bg-danger-soft',
    rest: 'border-line bg-paper',
}

function Choice({
    index,
    text,
    counterpart,
    state,
    delayed,
    isWord,
    onPress,
    onEdit,
    onTarget,
}: {
    index: number
    text: string
    counterpart: string
    state: ChoiceState
    delayed: boolean
    isWord: boolean
    onPress: () => void
    onEdit: () => void
    onTarget: (choiceIndex: number | null) => void
}) {
    const isReduced = useReducedMotion()
    const isRevealed = state === 'correct' || state === 'wrong' || state === 'rest'
    const isInked = state === 'correct'
    const delay = isInked && delayed ? DURATION.answerDelay : 0
    const isLong = text.length > LONG_CHOICE_LENGTH

    return (
        <motion.div
            className="relative"
            animate={{ x: state === 'wrong' && !isReduced ? SHAKE_X : 0 }}
            transition={{ duration: DURATION.shake }}
            onPointerEnter={() => onTarget(index)}
            onPointerLeave={() => onTarget(null)}
            onFocus={() => onTarget(index)}
        >
            <HapticButton
                data-choice={index}
                data-state={state}
                aria-disabled={isRevealed || undefined}
                onClick={onPress}
                style={{ transitionDelay: `${delay}s` }}
                className={cn(
                    // 右の余白は、答え合わせで出す「直す」の場所。低い画面では全体を詰める
                    'flex min-h-16 w-full items-center gap-3 rounded-card border py-2 pl-3 pr-11 text-left [@media(max-height:700px)]:min-h-13 [@media(max-height:700px)]:py-1.5 transition-[background-color,border-color,transform] active:scale-[0.99]',
                    STATE_CLASS[state],
                )}
            >
                <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center">
                    {state === 'correct' ? (
                        <LuCheck className="size-5 animate-ink-appear text-success" style={{ animationDelay: `${delay}s` }} />
                    ) : state === 'wrong' ? (
                        <LuX className="size-5 text-danger" />
                    ) : (
                        <>
                            <span className="size-3.5 rounded-full border border-line-strong lg:hidden" />
                            <Kbd className="max-lg:hidden">{index + 1}</Kbd>
                        </>
                    )}
                </span>
                <span
                    className={cn(
                        'min-w-0 flex-1 break-words leading-snug',
                        isWord ? 'font-word text-lg' : isLong ? 'text-[13px]' : 'text-[15px]',
                        state === 'rest' ? 'text-ink-muted' : 'text-ink',
                    )}
                >
                    {/* 一筆は文字の長さに合わせる */}
                    <span className="relative inline-block max-w-full align-middle">
                        <span className={cn(isLong ? 'line-clamp-3 [@media(max-height:700px)]:line-clamp-2' : 'line-clamp-2')}>
                            {isWord ? text : <Phrases text={text} />}
                        </span>
                        {isInked && (
                            <BrushStroke
                                variant="answer"
                                drawOnMount
                                delayMs={delay * 1000}
                                className="absolute -bottom-1 left-0 h-1.5 text-success"
                            />
                        )}
                    </span>
                </span>
                {/* 何の言葉だったか。答える前から場所を取り、答えても行の高さと折り返しを変えない */}
                <span
                    data-counterpart
                    className={cn(
                        'shrink-0 text-right text-xs leading-snug text-ink-muted',
                        // 選択肢が言葉なら、添えるのは長めの意味
                        isWord ? 'line-clamp-2 max-w-[55%] break-words' : 'max-w-[38%] truncate',
                        isRevealed ? 'animate-ink-appear' : 'invisible',
                    )}
                >
                    {counterpart}
                </span>
                {isRevealed && <span className="sr-only">{state === 'correct' ? '（正解）' : state === 'wrong' ? '（選んだ答え）' : ''}</span>}
            </HapticButton>
            {isRevealed && (
                <IconButton
                    label={`「${isWord ? text : counterpart}」を直す`}
                    icon={<LuPencil className="size-4" />}
                    onClick={onEdit}
                    className="absolute right-0 top-1/2 -translate-y-1/2 animate-ink-appear"
                />
            )}
        </motion.div>
    )
}
