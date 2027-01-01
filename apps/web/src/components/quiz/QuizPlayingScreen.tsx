import { AnimatePresence, motion, useAnimate } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BsVolumeMute, BsVolumeUp, BsX } from 'react-icons/bs'
import { useTtsPlayer, useVoiceEnabled } from '~/hooks/use-tts'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { playQuizAnswerSound } from '~/lib/quiz-sound'
import type { QuizDirection, QuizQuestion, QuizSessionItem, QuizTimeLimit } from '~/types'

interface QuizPlayingScreenProps {
    question: QuizQuestion
    currentIndex: number
    total: number
    timeLimitSeconds: QuizTimeLimit
    // プロンプトの読み上げ言語切り替えに使う（wordToMeaning=英単語→en / meaningToWord=日本語の意味→ja）
    direction: QuizDirection
    // 表示用レコード(QuizSessionItem)をそのまま親に渡す。時間切れは selectedText: null。
    onAnswer: (item: QuizSessionItem) => void
    onQuit: () => void
}

// 出題画面。選択肢タップで即時フィードバック（正解=green/不正解=red+シェイク）を出し、
// 約1秒後に次問へ進む。問題ごとに key を切り替えて AnimatePresence でカードを差し替える。
export function QuizPlayingScreen({
    question,
    currentIndex,
    total,
    timeLimitSeconds,
    direction,
    onAnswer,
    onQuit,
}: QuizPlayingScreenProps) {
    // 音声トグルはクイズ全体で1つの状態（設定画面とも共有）。再生器はこのクイズセッション
    // (playingフェーズ)を通して1つ持ち、Blob URLキャッシュをまたいで使い回す。
    const { enabled: voiceEnabled, toggle: toggleVoice } = useVoiceEnabled()
    const { play, stop } = useTtsPlayer()

    return (
        // 没入モード（Header/Footerを隠す）で消えた縦幅を、このコンテナ自体の高さで埋める。
        // 100dvhから_content.tsx側のimmersive時の上下余白(app.cssの--immersive-pad-*)を
        // 差し引いた高さ。
        <div className="flex flex-col gap-6 pb-16 min-h-[calc(100dvh_-_var(--immersive-pad-top)_-_var(--immersive-pad-bottom))]">
            {/* ヘッダー: 閉じるボタン + プログレス（音声トグルはプロンプトカード右上角） */}
            <div className="space-y-3">
                <div className="flex items-center justify-between">
                    <button
                        type="button"
                        onClick={() => {
                            haptic('light')
                            onQuit()
                        }}
                        aria-label="クイズをやめる"
                        className="h-12 w-12 rounded-full flex items-center justify-center bg-white/60 backdrop-blur-xl border border-line shadow-sm text-ink-soft active:scale-90 transition"
                    >
                        <BsX className="h-6 w-6" />
                    </button>
                    <span className="text-[13px] text-ink-muted tabular-nums">
                        {currentIndex + 1} / {total}
                    </span>
                </div>
                <div className="h-1 w-full bg-wash-strong rounded-full overflow-hidden">
                    <motion.div
                        className="h-full bg-ink rounded-full"
                        initial={false}
                        animate={{ width: `${((currentIndex + 1) / total) * 100}%` }}
                        transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
                    />
                </div>
            </div>

            <AnimatePresence mode="wait">
                <QuizQuestionCard
                    key={`${question.wordId}-${question.meaningId}`}
                    question={question}
                    timeLimitSeconds={timeLimitSeconds}
                    direction={direction}
                    voiceEnabled={voiceEnabled}
                    onToggleVoice={() => {
                        haptic('light')
                        // OFFにした瞬間に再生中の音声を即停止する
                        if (voiceEnabled) stop()
                        toggleVoice()
                    }}
                    play={play}
                    stop={stop}
                    onAnswer={onAnswer}
                />
            </AnimatePresence>
        </div>
    )
}

// 残り時間がこの割合を切ったらシークバーの色を赤系へ遷移させる（緊張感の演出）
const TIMER_DANGER_RATIO = 0.3

function QuizQuestionCard({
    question,
    timeLimitSeconds,
    direction,
    voiceEnabled,
    onToggleVoice,
    play,
    stop,
    onAnswer,
}: {
    question: QuizQuestion
    timeLimitSeconds: QuizTimeLimit
    direction: QuizDirection
    voiceEnabled: boolean
    onToggleVoice: () => void
    play: (text: string) => void
    stop: () => void
    onAnswer: (item: QuizSessionItem) => void
}) {
    const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
    // 「わからない」で回答した場合。不正解として記録するが、選択肢のハイライト
    // (正解=緑/誤答=赤)は出さない（自分で選んでいないため、答え合わせの演出をしない）。
    const [skipped, setSkipped] = useState(false)
    const [locked, setLocked] = useState(false)
    const [scope, animate] = useAnimate<HTMLDivElement>()

    // 音声トグルONなら問題表示と同時に自動再生する。回答後のフィードバック表示中は
    // 止めず、次の問題への遷移・アンマウント時（「やめる」等）に必ず止める。
    useEffect(() => {
        if (!voiceEnabled) return
        play(question.prompt)
        return () => stop()
        // question(=key)ごとにQuizQuestionCard自体がremountされるため、voiceEnabledの
        // 変化にだけ反応させればよい（下のタイマーeffectと同じ理由でquestion/play/stopは
        // 依存に含めない）
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [voiceEnabled])

    // 時間切れのコールバックはマウント時に一度だけ張る（=そのときの props を閉じ込める）ため、
    // 出題中にトグルが切り替わっても最新値を読めるよう ref に持つ。
    const voiceEnabledRef = useRef(voiceEnabled)
    voiceEnabledRef.current = voiceEnabled

    // タイムアウト判定はアニメーション(表示)に依存させず、マウント時に一度だけ張る
    // setTimeout（deadline方式）で行う。二重発火防止は ref で行い、state の再レンダリングを待たない。
    const answeredRef = useRef(false)
    const deadlineTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const barControlsRef = useRef<ReturnType<typeof animate> | null>(null)

    // 正誤フィードバックを一拍(600ms)見せたあと、表示用レコードを組み立てて親に渡す
    // （テンポ優先で静止時間は最小限。アニメーション自体は速めない）。
    // タイマーは ref に保持し、フィードバック中に「やめる」等でアンマウントされた場合は
    // クリーンアップで破棄する（config に戻った後に回答記録が誤発火するのを防ぐ）
    const FEEDBACK_DELAY_MS = 600
    const submitAfterDelay = (
        selectedText: string | null,
        correct: boolean,
        isSkipped = false,
    ) => {
        feedbackTimeoutRef.current = setTimeout(() => {
            onAnswer({
                wordId: question.wordId,
                meaningId: question.meaningId,
                prompt: question.prompt,
                selectedText,
                correctText: question.choices[question.correctIndex],
                correct,
                skipped: isSkipped,
            })
        }, FEEDBACK_DELAY_MS)
    }

    const handleTimeout = () => {
        if (answeredRef.current) return
        answeredRef.current = true
        barControlsRef.current?.stop()
        setLocked(true)
        haptic('error')
        if (voiceEnabledRef.current) playQuizAnswerSound(false)
        submitAfterDelay(null, false)
    }

    // 「わからない」: 不正解として記録し、音も不正解と同じにする。
    // ただし答え合わせ（選択肢の色分け・シェイク）はせず、静かに次の問題へ進む。
    const handleSkip = () => {
        if (answeredRef.current) return
        answeredRef.current = true
        if (deadlineTimeoutRef.current) clearTimeout(deadlineTimeoutRef.current)
        barControlsRef.current?.stop()
        setLocked(true)
        setSkipped(true)
        haptic('error')
        if (voiceEnabledRef.current) playQuizAnswerSound(false)
        submitAfterDelay(null, false, true)
    }

    const handleSelect = (idx: number) => {
        if (answeredRef.current) return
        answeredRef.current = true
        if (deadlineTimeoutRef.current) clearTimeout(deadlineTimeoutRef.current)
        // 回答した瞬間にシークバーをその位置で止める（フィードバック表示中は進まない）
        barControlsRef.current?.stop()
        setLocked(true)
        setSelectedIndex(idx)
        const correct = idx === question.correctIndex
        haptic(correct ? 'success' : 'error')
        if (voiceEnabledRef.current) playQuizAnswerSound(correct)
        submitAfterDelay(question.choices[idx], correct)
    }

    useEffect(() => {
        if (scope.current) {
            // width は制限時間いっぱいをかけて100%→0%に一定速度で減らす。
            // backgroundColor だけ times を上書きし、残り30%(times: 0.7〜1)の間だけ
            // black/20→red に遷移させる（width と times を共有すると、backgroundColor に
            // 合わせて width の減少も残り30%まで足止めされてしまうため個別に指定する）。
            // 個別指定は全体の duration / ease を引き継がないので、ここにも同じ値を書く
            // （書かないと既定の短い時間で赤まで進み、出題直後から赤くなる）。
            barControlsRef.current = animate(
                scope.current,
                {
                    width: ['100%', '0%'],
                    backgroundColor: ['rgba(0,0,0,0.2)', 'rgba(0,0,0,0.2)', '#ef4444'],
                },
                {
                    duration: timeLimitSeconds,
                    ease: 'linear',
                    backgroundColor: {
                        duration: timeLimitSeconds,
                        ease: 'linear',
                        times: [0, 1 - TIMER_DANGER_RATIO, 1],
                    },
                },
            )
        }

        const deadline = Date.now() + timeLimitSeconds * 1000
        deadlineTimeoutRef.current = setTimeout(handleTimeout, Math.max(0, deadline - Date.now()))

        return () => {
            barControlsRef.current?.stop()
            if (deadlineTimeoutRef.current) clearTimeout(deadlineTimeoutRef.current)
            if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current)
        }
        // question(=key) ごとに QuizQuestionCard 自体が remount されるため、マウント時の1回だけでよい
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
            className="flex-1 flex flex-col gap-6 min-h-0"
        >
            {/* プロンプトカード: 長文の意味でも崩れないよう中央寄せ・可変高さ。
                flex-1で余った縦幅を吸収し、選択肢群をその下へ押し下げる（min-h-[140px]は下限として維持）。
                右上角の音声トグル（アイコンのみ。ON=黒/OFF=灰）で自動再生・停止を一括管理する */}
            <div className="relative flex-1 rounded-3xl border border-line bg-paper-sunken backdrop-blur-xl px-6 py-10 flex items-center justify-center text-center min-h-[140px]">
                <button
                    type="button"
                    onClick={onToggleVoice}
                    aria-label={voiceEnabled ? '音声をオフにする' : '音声をオンにする'}
                    aria-pressed={voiceEnabled}
                    className={`absolute top-2.5 right-2.5 p-2.5 transition-all active:scale-90 ${
                        voiceEnabled ? 'text-ink-soft' : 'text-ink-faint'
                    }`}
                >
                    {voiceEnabled ? <BsVolumeUp className="h-5 w-5" /> : <BsVolumeMute className="h-5 w-5" />}
                </button>
                <p
                    className={cn(
                        'text-ink break-words',
                        direction === 'wordToMeaning' ? 'font-word text-[2rem]' : 'text-[1.35rem] font-medium',
                        'leading-snug',
                    )}
                >
                    {question.prompt}
                </p>
            </div>

            {/* 選択肢 */}
            <div className="space-y-3">
                {question.choices.map((choice, idx) => {
                    const isSelected = selectedIndex === idx
                    const isCorrectChoice = idx === question.correctIndex

                    let stateClass = 'bg-white border-line text-ink-soft'
                    // 「わからない」のときは答え合わせをしないので、通常表示のまま据え置く
                    if (locked && !skipped) {
                        if (isCorrectChoice) {
                            stateClass = 'bg-success-soft border-success/40 text-success'
                        } else if (isSelected) {
                            stateClass = 'bg-danger-soft border-danger/40 text-danger'
                        } else {
                            stateClass = 'bg-white border-line text-ink-faint'
                        }
                    }

                    const shouldShake = locked && !skipped && isSelected && !isCorrectChoice

                    return (
                        <motion.button
                            key={idx}
                            type="button"
                            disabled={locked}
                            onClick={() => handleSelect(idx)}
                            animate={shouldShake ? { x: [0, -8, 8, -6, 6, 0] } : { x: 0 }}
                            transition={{ duration: 0.4 }}
                            className={cn(
                                'w-full rounded-[14px] border px-5 py-4 text-left transition-colors',
                                direction === 'meaningToWord' ? 'font-word text-lg' : 'text-[15px]',
                                'leading-snug',
                                stateClass,
                                !locked && 'active:scale-[0.98]',
                            )}
                        >
                            {choice}
                        </motion.button>
                    )
                })}
            </div>

            {/* 「わからない」: 押下・選択時に色が付く範囲を選択肢と揃えるため、
                幅・角丸・余白は選択肢と同じにする（枠線を持たず文字も中央・グレーなので
                5つ目の選択肢には見えない）。選択肢群との距離も -mt-3 で 12px に詰めて
                (親の gap-6 を相殺)、同じグループに属することを示す。
                回答後も高さを保ったまま残すことで、レイアウトが跳ねないようにする。 */}
            <div className="-mt-3">
                <button
                    type="button"
                    disabled={locked}
                    onClick={handleSkip}
                    className={`w-full rounded-[14px] border border-transparent px-5 py-4 text-center text-[14px] leading-snug transition-colors ${
                        locked
                            ? skipped
                                ? 'bg-wash text-ink-muted'
                                : 'text-ink-faint'
                            : 'text-ink-muted active:bg-wash'
                    }`}
                >
                    わからない
                </button>
            </div>

            {/* 各問の制限時間シークバー。祖先(PhaseTransition/AnimatedOutlet)がtransformを持つため
                position:fixed が viewport ではなくその祖先に束縛されてしまう。
                ImagePicker のライトボックスと同じ理由で body 直下に Portal する。 */}
            {typeof document !== 'undefined' &&
                createPortal(
                    <div className="fixed left-1/2 -translate-x-1/2 bottom-[calc(env(safe-area-inset-bottom)_+_16px)] w-[430px] max-w-[calc(100vw-16px)] px-3 z-40 pointer-events-none">
                        <div className="h-1.5 w-full bg-wash-strong rounded-full overflow-hidden">
                            <div
                                ref={scope}
                                className="h-full rounded-full"
                                style={{ width: '100%', backgroundColor: 'rgba(0,0,0,0.2)' }}
                            />
                        </div>
                    </div>,
                    document.body,
                )}
        </motion.div>
    )
}
