import { WORD_FIELDS } from '@hudeato/schema'
import type { QuizChoiceOrigin, QuizDirection } from '@hudeato/schema'
import { animate, AnimatePresence, motion, useIsPresent, useMotionValue, useTransform, type MotionValue } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { LuPencil, LuVolume2, LuVolumeX } from 'react-icons/lu'
import { QuickEditDialog, type QuickEditTarget, type WordEdit } from '~/components/study/QuickEditDialog'
import { StudyHeader } from '~/components/study/StudyHeader'
import { Button } from '~/components/ui/Button'
import { IconButton } from '~/components/ui/IconButton'
import { Kbd } from '~/components/ui/Kbd'
import { Phrases } from '~/components/ui/Phrases'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { FitWord } from '~/components/word/FitWord'
import { useHotkeys } from '~/hooks/use-hotkeys'
import { useQuizExplanation } from '~/hooks/use-quiz'
import { useTtsPlayer, useVoiceEnabled } from '~/hooks/use-tts'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { DURATION, isKeyboardInput, SPRING_UI, TRANSITION, useReducedMotion } from '~/lib/motion'
import { playQuizAnswerSound, primeQuizSound } from '~/lib/quiz-sound'
import type { QuizQuestion, QuizSessionItem, QuizTimeLimit } from '~/types'
import { QuizChoices, type QuizAnswer } from './QuizChoices'

// 正解を見せてから次へ進むまで。一筆が引ききってから一呼吸おく
const NEXT_AFTER_CORRECT_MS = 1100
// 答えた直後の押し間違いで、正解の一筆を見逃さないための間
const TAP_TO_NEXT_GUARD_MS = 300

const PROMPT_LABEL: Record<QuizDirection, string> = {
    wordToMeaning: 'この言葉の意味は',
    meaningToWord: 'この意味の言葉は',
}

// 次の問題へ: 上の紙を送り出すと、下の紙が現れる。キーボードなら待たせない
const PAPER = {
    under: (instant: boolean) => (instant ? {} : { scale: 0.97 }),
    top: { x: 0, rotate: 0, scale: 1, opacity: 1, transition: SPRING_UI },
    sent: ({ instant, isReduced }: { instant: boolean; isReduced: boolean }) =>
        instant || isReduced
            ? { opacity: 0, transition: instant ? TRANSITION.instant : TRANSITION.fade }
            : { x: '-112%', rotate: -4, transition: TRANSITION.paperOut },
}

export function QuizPlay({
    wordSetId,
    questions,
    direction,
    timeLimit,
    onAnswer,
    onFinish,
    onQuit,
    onEdited,
}: {
    wordSetId: string
    questions: QuizQuestion[]
    direction: QuizDirection
    timeLimit: QuizTimeLimit
    /** 1問答えるたび */
    onAnswer: (item: QuizSessionItem) => void
    onFinish: (items: QuizSessionItem[]) => void
    onQuit: () => void
    onEdited: (edit: WordEdit) => void
}) {
    const [index, setIndex] = useState(0)
    const [answer, setAnswer] = useState<QuizAnswer | null>(null)
    const [editTarget, setEditTarget] = useState<QuickEditTarget | null>(null)
    // 編集した問題は、自動で先へ進めない
    const [isHeld, setHeld] = useState(false)
    const question = questions[index]
    const total = questions.length

    // 連打しても1問が2回数えられないよう、描画を待たずに参照する値
    const answerRef = useRef<QuizAnswer | null>(null)
    const indexRef = useRef(0)
    const answeredAtRef = useRef(0)
    const itemsRef = useRef<QuizSessionItem[]>([])
    const targetChoiceRef = useRef<number | null>(null)

    const { enabled: voiceEnabled, toggle: toggleVoice } = useVoiceEnabled()
    const { play, stop, prefetch } = useTtsPlayer()
    const isReduced = useReducedMotion()

    useEffect(() => {
        if (!voiceEnabled) return
        void play(question.prompt)
        const next = questions[index + 1]
        if (next) prefetch(next.prompt)
        return stop
        // 問題が変わったときと、音を入れたときだけ読む（直した文言では読み直さない）
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [index, voiceEnabled])

    const reveal = useCallback(
        (choiceIndex: number | null, reason: QuizAnswer['reason']) => {
            if (answerRef.current) return
            const current = questions[indexRef.current]
            const correct = choiceIndex === current.correctIndex
            const next = { choiceIndex, reason, correct }
            answerRef.current = next
            answeredAtRef.current = performance.now()
            setAnswer(next)
            setHeld(false)
            haptic(correct ? 'success' : 'error')
            if (voiceEnabled) playQuizAnswerSound(correct)
            const item: QuizSessionItem = {
                wordId: current.wordId,
                meaningId: current.meaningId,
                prompt: current.prompt,
                selectedText: choiceIndex === null ? null : current.choices[choiceIndex],
                correctText: current.choices[current.correctIndex],
                correct,
                skipped: reason === 'skipped',
            }
            itemsRef.current.push(item)
            onAnswer(item)
        },
        [questions, voiceEnabled, onAnswer],
    )

    const advance = useCallback(() => {
        if (!answerRef.current) return
        answerRef.current = null
        targetChoiceRef.current = null
        const next = indexRef.current + 1
        if (next >= total) {
            onFinish(itemsRef.current)
            return
        }
        indexRef.current = next
        setIndex(next)
        setAnswer(null)
    }, [total, onFinish])

    useEffect(() => {
        if (!answer?.correct || isHeld) return
        const timer = setTimeout(advance, NEXT_AFTER_CORRECT_MS)
        return () => clearTimeout(timer)
    }, [answer, isHeld, advance])

    // 残り時間（1 → 0）。画面を離れている間は止める
    const remaining = useMotionValue(1)
    useEffect(() => {
        remaining.jump(1)
    }, [index, remaining])
    useEffect(() => {
        if (answer) return
        const controls = animate(remaining, 0, {
            duration: timeLimit * remaining.get(),
            ease: 'linear',
            onComplete: () => reveal(null, 'timeout'),
        })
        const sync = () => (document.hidden ? controls.pause() : controls.play())
        document.addEventListener('visibilitychange', sync)
        return () => {
            document.removeEventListener('visibilitychange', sync)
            controls.stop()
        }
    }, [index, answer, timeLimit, reveal, remaining])

    const edit = (origin: QuizChoiceOrigin | QuickEditTarget) => {
        stop()
        setHeld(true)
        setEditTarget({ wordId: origin.wordId, meaningId: origin.meaningId })
    }

    const select = (number: number) => () => reveal(number, 'chosen')
    useHotkeys({
        '1': select(0),
        '2': select(1),
        '3': select(2),
        '4': select(3),
        '0': () => reveal(null, 'skipped'),
        space: advance,
        enter: advance,
        e: () => {
            if (!answerRef.current) return
            const target = targetChoiceRef.current
            edit(target === null ? question : question.choiceOrigins[target])
        },
        escape: onQuit,
    })

    const handleSaved = (saved: WordEdit) => onEdited(saved)

    return (
        <div
            onPointerDownCapture={primeQuizSound}
            className="flex h-[calc(100dvh_-_var(--immersive-pad-top)_-_var(--immersive-pad-bottom))] flex-col gap-4 lg:mx-auto lg:max-w-[66rem]"
        >
            <StudyHeader
                closeLabel="クイズをやめる"
                onClose={onQuit}
                done={index + (answer ? 1 : 0)}
                position={index + 1}
                total={total}
                unit="問"
                actions={
                    <IconButton
                        label={voiceEnabled ? '発音と効果音を切る' : '発音と効果音を入れる'}
                        aria-pressed={voiceEnabled}
                        icon={voiceEnabled ? <LuVolume2 /> : <LuVolumeX />}
                        onClick={() => {
                            if (voiceEnabled) stop()
                            toggleVoice()
                        }}
                    />
                }
            />

            <div className="flex min-h-0 flex-1 flex-col gap-4 lg:my-auto lg:max-h-[32rem] lg:flex-row lg:gap-8">
                <div className="relative grid min-h-48 flex-1 [@media(max-height:700px)]:min-h-36 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
                    <AnimatePresence initial={false} custom={{ instant: isKeyboardInput(), isReduced }}>
                        <motion.div
                            key={index}
                            custom={isKeyboardInput()}
                            variants={PAPER}
                            initial="under"
                            animate="top"
                            exit="sent"
                            style={{ zIndex: total - index }}
                            className="col-start-1 row-start-1 min-h-0"
                        >
                            <QuestionPaper
                                wordSetId={wordSetId}
                                question={question}
                                direction={direction}
                                answer={answer}
                                remaining={remaining}
                                onTap={() => {
                                    if (!answer?.correct) return
                                    if (performance.now() - answeredAtRef.current > TAP_TO_NEXT_GUARD_MS) advance()
                                }}
                                onEdit={() => edit(question)}
                            />
                        </motion.div>
                    </AnimatePresence>
                </div>

                <motion.div
                    key={index}
                    initial={index === 0 || isKeyboardInput() ? false : { opacity: 0.4 }}
                    animate={{ opacity: 1 }}
                    transition={TRANSITION.fade}
                    className="shrink-0 lg:flex lg:w-[26rem] lg:flex-col lg:justify-center"
                >
                    <QuizChoices
                        choices={question.choices}
                        origins={question.choiceOrigins}
                        correctIndex={question.correctIndex}
                        answer={answer}
                        isWordChoices={direction === 'meaningToWord'}
                        onSelect={(choiceIndex) => reveal(choiceIndex, choiceIndex === null ? 'skipped' : 'chosen')}
                        onNext={advance}
                        onEdit={edit}
                        onTarget={(choiceIndex) => (targetChoiceRef.current = choiceIndex)}
                        nextLabel={index + 1 >= total ? '結果を見る' : '次の問題へ'}
                    />
                </motion.div>
            </div>

            <QuickEditDialog
                wordSetId={wordSetId}
                target={editTarget}
                onClose={() => setEditTarget(null)}
                onSaved={handleSaved}
            />
        </div>
    )
}

const promptSize = (text: string) => {
    if (text.length <= 8) return 'text-[2.75rem] leading-tight lg:text-6xl'
    if (text.length <= 18) return 'text-3xl leading-snug lg:text-4xl [@media(max-height:700px)]:text-2xl'
    if (text.length <= 60) return 'text-xl leading-relaxed lg:text-2xl [@media(max-height:700px)]:text-base'
    return 'text-base leading-relaxed lg:text-lg'
}

const VERDICT: Record<'correct' | 'chosen' | 'skipped' | 'timeout', string> = {
    correct: '正解',
    chosen: '正しくはこちら',
    skipped: '答えはこちら',
    timeout: '時間になりました',
}

function QuestionPaper({
    wordSetId,
    question,
    direction,
    answer,
    remaining,
    onTap,
    onEdit,
}: {
    wordSetId: string
    question: QuizQuestion
    direction: QuizDirection
    answer: QuizAnswer | null
    remaining: MotionValue<number>
    onTap: () => void
    onEdit: () => void
}) {
    const isPresent = useIsPresent()
    // 送り出している紙は、離れた瞬間の中身のまま触れなくする
    const frozenRef = useRef(answer)
    if (isPresent) frozenRef.current = answer
    const shown = frozenRef.current
    const isReduced = useReducedMotion()
    const slotRef = useRef<HTMLDivElement>(null)
    const { promptRef, promptY, coveredHeight } = usePromptSlide(shown !== null, slotRef, isReduced)

    return (
        <div
            inert={!isPresent}
            onClick={onTap}
            className="paper-grain relative flex h-full flex-col overflow-hidden rounded-card border border-line bg-paper-raised shadow-[0_1px_0_#fff,0_2px_0_#e3dfd5,0_6px_16px_rgb(29_28_26_/_0.07)]"
        >
            <p className="px-5 pt-4 text-[13px] text-ink-muted">{PROMPT_LABEL[direction]}</p>
            {/* 答える前は言葉が紙の中央。答えると言葉が上へ寄り、空いた下に答えが現れる */}
            <div className="relative min-h-0 flex-1">
                {/* 箱は縮めず下の余白で寄せる。滑っている途中の言葉が切れないように */}
                <div className="@container absolute inset-0 flex overflow-y-auto px-6 pt-2" style={{ paddingBottom: coveredHeight + 8 }}>
                    <motion.p
                        ref={promptRef}
                        style={{ y: promptY }}
                        className={cn(
                            'm-auto max-w-full break-words text-center text-ink',
                            promptSize(question.prompt),
                            direction === 'wordToMeaning' ? 'font-word' : 'text-phrase',
                        )}
                    >
                        {direction === 'wordToMeaning' ? <FitWord text={question.prompt} /> : <Phrases text={question.prompt} />}
                    </motion.p>
                </div>
                <div
                    ref={slotRef}
                    className="absolute inset-x-0 bottom-0 flex h-[50%] max-h-60 min-h-20 flex-col [@media(max-height:700px)]:h-[44%] [@media(max-height:700px)]:min-h-16"
                >
                    {shown && (
                        <Explanation
                            wordSetId={wordSetId}
                            question={question}
                            answer={shown}
                            isWordAnswer={direction === 'meaningToWord'}
                            onEdit={onEdit}
                        />
                    )}
                </div>
            </div>
            <TimerLine remaining={remaining} isStopped={shown !== null} />
        </div>
    )
}

/**
 * 答えが出たら、問題文の下を答えの欄に明け渡す。並びは一度に変え、
 * 変わる前の位置から transform で滑らせる（高さは動かさない）
 */
function usePromptSlide(isShown: boolean, slotRef: RefObject<HTMLDivElement | null>, isReduced: boolean) {
    const promptRef = useRef<HTMLParagraphElement>(null)
    const promptY = useMotionValue(0)
    const [coveredHeight, setCoveredHeight] = useState(0)
    // 直前に描いたときの位置（滑り始める場所）と、そのとき覆っていた高さ
    const lastRef = useRef({ top: 0, covered: 0 })

    useLayoutEffect(() => {
        setCoveredHeight(isShown ? (slotRef.current?.offsetHeight ?? 0) : 0)
    }, [isShown, slotRef])

    useLayoutEffect(() => {
        const prompt = promptRef.current
        if (!prompt) return
        const from = lastRef.current
        lastRef.current = { top: prompt.offsetTop, covered: coveredHeight }
        if (from.covered === coveredHeight || isReduced) return
        // set だと移し替えを速さと数え、ばねが一度逆へ振れる
        promptY.jump(from.top - prompt.offsetTop)
        void animate(promptY, 0, isKeyboardInput() ? TRANSITION.exit : SPRING_UI)
    })

    return { promptRef, promptY, coveredHeight }
}

// 残りがこの割合を切ったら、線を朱にする
const TIMER_WARNING = 0.3

function TimerLine({ remaining, isStopped }: { remaining: MotionValue<number>; isStopped: boolean }) {
    const warning = useTransform(remaining, (value) => (value < TIMER_WARNING ? 1 : 0))
    return (
        <div
            aria-hidden="true"
            className={cn('mx-5 my-2.5 h-[3px] shrink-0 overflow-hidden rounded-full bg-wash', isStopped && 'opacity-40')}
        >
            <motion.div style={{ scaleX: remaining }} className="relative h-full w-full origin-left bg-ink-faint">
                <motion.div style={{ opacity: warning }} className="absolute inset-0 bg-danger" />
            </motion.div>
        </div>
    )
}

function Explanation({
    wordSetId,
    question,
    answer,
    isWordAnswer,
    onEdit,
}: {
    wordSetId: string
    question: QuizQuestion
    answer: QuizAnswer
    /** 答えが集めた言葉そのものか */
    isWordAnswer: boolean
    onEdit: () => void
}) {
    // 送り出す紙は DOM を並べ替えられることがあり、CSS の動きは最初からやり直される
    const isPresent = useIsPresent()
    // 間違えた問題だけ、例文などを取りに行く
    const word = useQuizExplanation(wordSetId, question.wordId, !answer.correct)
    const meaning = word.data?.meanings.find((item) => item.id === question.meaningId)
    const details = meaning
        ? [
              { label: WORD_FIELDS.example.label, value: meaning.example },
              { label: WORD_FIELDS.collocation.label, value: meaning.collocation },
              { label: WORD_FIELDS.synonym.label, value: meaning.synonym },
              { label: WORD_FIELDS.etymology.label, value: meaning.etymology },
          ].filter((detail) => detail.value?.trim())
        : []

    return (
        <div
            // 問題文が上へ抜けてから現れる（重なって読めなくならないように）
            style={isPresent && !isKeyboardInput() ? { animationDelay: `${DURATION.exit}s` } : undefined}
            className={cn(
                'paper-grain flex min-h-0 flex-1 flex-col border-t border-dashed border-line-strong bg-paper-raised px-5 pt-2',
                isPresent && 'animate-ink-appear',
            )}
        >
            <div className="flex min-h-9 shrink-0 items-center gap-2">
                <p
                    role="status"
                    className={cn('shrink-0 text-sm font-medium', answer.correct ? 'text-success' : 'text-ink')}
                >
                    {VERDICT[answer.correct ? 'correct' : answer.reason]}
                    {!answer.correct && <span className="sr-only">。{question.choices[question.correctIndex]}</span>}
                </p>
                {meaning && (
                    <p className="min-w-0 truncate text-[13px] text-ink-muted">
                        {[meaning.partOfSpeech, meaning.phonetic].filter(Boolean).join('　')}
                    </p>
                )}
                <Button
                    variant="ghost"
                    size="sm"
                    className="-mr-2 ml-auto"
                    icon={<LuPencil aria-hidden />}
                    onClick={(event) => {
                        event.stopPropagation()
                        onEdit()
                    }}
                >
                    直す
                    <Kbd>E</Kbd>
                </Button>
            </div>
            {/* 正解なら解説は取りに行かず、答えそのものをもう一度目に入れる */}
            {answer.correct && (
                <div className="flex min-h-0 flex-1 overflow-y-auto pb-2">
                    <p
                        className={cn(
                            'm-auto max-w-full break-words text-center text-ink',
                            isWordAnswer ? 'font-word text-2xl leading-snug' : 'text-phrase text-lg leading-relaxed',
                        )}
                    >
                        {isWordAnswer ? (
                            question.choices[question.correctIndex]
                        ) : (
                            <Phrases text={question.choices[question.correctIndex] ?? ''} />
                        )}
                    </p>
                </div>
            )}
            {!answer.correct && (
                <div className="min-h-0 flex-1 overflow-y-auto">
                    {word.isPending ? (
                        <SkeletonRegion className="space-y-2 pt-1">
                            <Skeleton className="h-4 w-11/12" />
                            <Skeleton className="h-4 w-2/3" />
                        </SkeletonRegion>
                    ) : word.isError ? (
                        <p className="text-[13px] text-ink-muted">
                            くわしい説明を読み込めませんでした。正解は下の選択肢に出ています。
                        </p>
                    ) : (
                        <dl className="space-y-1.5 text-[13px] leading-relaxed">
                            {details.map((detail) => (
                                <div key={detail.label} className="flex gap-3">
                                    <dt className="w-24 shrink-0 text-ink-muted">{detail.label}</dt>
                                    <dd className="min-w-0 break-words text-ink-soft">
                                        <Phrases text={detail.value ?? ''} />
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    )}
                </div>
            )}
        </div>
    )
}
