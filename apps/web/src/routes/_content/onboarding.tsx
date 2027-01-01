import type { WordSetPreset } from '@hudeato/schema'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Navigate, useRouter } from '@tanstack/react-router'
import { animate, AnimatePresence, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { Wordmark } from '~/components/auth/AuthPaper'
import { BrushStroke } from '~/components/motion/BrushStroke'
import { SHELF_FLIGHT_ID, useFlight, wordFlightId } from '~/components/motion/flight'
import { InkSequence, InkText } from '~/components/motion/InkText'
import { ExampleCard } from '~/components/onboarding/ExampleCard'
import { PresetPicker } from '~/components/onboarding/PresetPicker'
import { Button } from '~/components/ui/Button'
import { ErrorState } from '~/components/ui/ErrorState'
import { inkPhrases } from '~/components/ui/Phrases'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { isWriting, useCompletion, useCompletionStream } from '~/hooks/use-completion-stream'
import { usePresets } from '~/hooks/use-presets'
import { useSurfaceHistory } from '~/hooks/use-surface-history'
import { dashboardQuery, useCreateWordSet, wordTextsQuery } from '~/hooks/use-words'
import { client } from '~/lib/api-client'
import { limitOf, readJson } from '~/lib/api-error'
import { notifyAuthChange } from '~/lib/auth-events'
import { cn } from '~/lib/cn'
import type { CompletionPhase } from '~/lib/completion/state'
import { useContentContext } from '~/lib/content-context'
import { haptic } from '~/lib/haptic'
import {
    chromeTransition,
    isKeyboardInput,
    OFFSET,
    prefersReducedMotion,
    SPRING_SURFACE,
    TRANSITION,
} from '~/lib/motion'
import { surfaceStack } from '~/lib/surface-history'

export const Route = createFileRoute('/_content/onboarding')({
    ssr: false,
    head: () => ({ meta: [{ title: 'はじめに | hudeato' }] }),
    component: OnboardingRoute,
})

// プリセットが1つも無いときに作るセットの名前
const DEFAULT_SET_NAME = 'わたしの言葉'
// ホームへ移る前に、中身が読めるのを待つ上限
const HOME_WAIT_MS = 2000
const SAVE_ERROR = '保存できませんでした。通信環境を確認して、もう一度お試しください'

const PLACEHOLDERS: Record<string, string> = {
    english: 'petrichor',
    japanese: '薫風',
    kanji: '邂逅',
    hobby: 'ドリップ',
}

type Step = 'choose' | 'flip' | 'collect'
const STEP_NUMBER: Record<Step, number> = { choose: 1, flip: 2, collect: 3 }

// カードの大きさ。画面の低い端末では縮めて、下の操作が隠れないようにする
const CARD_BOX = 'h-[min(24rem,52dvh)] min-h-[18rem] w-full max-w-[24rem]'

function OnboardingRoute() {
    const { session } = Route.useRouteContext()
    // 済ませた人は通さない。開いた時点で判断し、案内の途中で済みになっても続ける
    const [wasCompleted] = useState(() => Boolean(session.user.onboardingCompletedAt))
    return wasCompleted ? <Navigate to="/dashboard" replace /> : <OnboardingPage />
}

function OnboardingPage() {
    const router = useRouter()
    const { selectWordSet } = useContentContext()
    const presetsQuery = usePresets()
    const presets = presetsQuery.data
    const createWordSet = useCreateWordSet()
    const { collect } = useCompletionStream()
    const { launch } = useFlight()
    const queryClient = useQueryClient()

    const [step, setStep] = useState<Step>('choose')
    const [preset, setPreset] = useState<WordSetPreset | null>(null)
    const [exampleIndex, setExampleIndex] = useState(0)
    const [wordKey, setWordKey] = useState<string | null>(null)
    const [busy, setBusy] = useState<'later' | 'collect' | 'finish' | null>(null)
    const [error, setError] = useState('')
    const [isLeaving, setLeaving] = useState(false)
    // 選んだ紙の位置。そこから大きなカードに広げる
    const originRef = useRef<DOMRect | null>(null)
    const setIdRef = useRef<string | null>(null)
    const completionRef = useRef<Promise<boolean> | null>(null)
    const wordRef = useRef<HTMLParagraphElement>(null)
    const entry = useCompletion(wordKey)

    // プリセットが1つも公開されていなければ、見本を飛ばして集める
    const hasNoPresets = presets?.length === 0
    const currentStep: Step = hasNoPresets ? 'collect' : step

    const goBack = () => {
        setError('')
        setStep((current) => (current === 'collect' && preset ? 'flip' : 'choose'))
    }
    // 端末の「戻る」は、1つ前の紙に戻る
    useSurfaceHistory(step !== 'choose' && !wordKey && !isLeaving, () => {
        goBack()
        return true
    })

    const ensureSet = async (chosen: WordSetPreset | undefined) => {
        if (setIdRef.current) return setIdRef.current
        const name = chosen?.name ?? DEFAULT_SET_NAME
        // やり直しや別の端末で作ってあれば、重ねて作らない
        const sets = await readJson<Array<{ id: string; name: string }>>(
            await client.api.v1.sets.$get(),
        )
        const existing = sets.find((set) => set.name === name) ?? sets[0]
        if (existing) return (setIdRef.current = existing.id)
        const response = await createWordSet.mutateAsync({ name, presetId: chosen?.id })
        if (!response.data) throw new Error('set not created')
        return (setIdRef.current = response.data.id)
    }

    /** 案内を済みにする。失敗したら false */
    const complete = () => {
        completionRef.current ??= client.api.v1.onboarding.complete
            .$post()
            .then((res) => {
                if (!res.ok) throw new Error(String(res.status))
                // 覚えているセッションを捨てて、次の画面で読み直す
                notifyAuthChange()
                return true
            })
            .catch(() => {
                completionRef.current = null
                return false
            })
        return completionRef.current
    }

    const leave = (beforeNavigate?: () => void) => {
        setLeaving(true)
        beforeNavigate?.()
        surfaceStack().afterAllClosed(
            () => void router.navigate({ to: '/dashboard', replace: true }),
        )
    }

    const fail = (reason: unknown) => {
        haptic('error')
        setBusy(null)
        // 上限は共通のダイアログが知らせる
        if (!limitOf(reason)) setError(SAVE_ERROR)
    }

    const later = async () => {
        if (busy) return
        setBusy('later')
        setError('')
        try {
            const chosen = preset ?? presets?.[0]
            selectWordSet(await ensureSet(chosen))
            if (!(await complete())) throw new Error('not completed')
            leave()
        } catch (reason) {
            fail(reason)
        }
    }

    const handlePick = (chosen: WordSetPreset, from: DOMRect) => {
        originRef.current = from
        // 選び直したら、作るセットも選び直したものにする
        setIdRef.current = null
        setPreset(chosen)
        setExampleIndex(0)
        setError('')
        setStep('flip')
    }

    const handleCollect = async (text: string) => {
        if (busy) return
        setBusy('collect')
        setError('')
        try {
            const setId = await ensureSet(preset ?? undefined)
            selectWordSet(setId)
            const handle = collect({ setId, text })
            setWordKey(handle.key)
            setBusy(null)
            // 保存できたら、この先で画面を閉じても案内はもう出さない
            if (await handle.saved) void complete()
        } catch (reason) {
            fail(reason)
        }
    }

    /** ホームの中身を先に読み、着地先の無い画面を挟まない。遅ければ待たずに移る */
    const preloadHome = () => {
        const setId = setIdRef.current
        if (!setId) return
        return Promise.race([
            Promise.all([
                queryClient.prefetchQuery(dashboardQuery(setId)),
                queryClient.prefetchQuery(wordTextsQuery(setId)),
            ]),
            new Promise((resolve) => setTimeout(resolve, HOME_WAIT_MS)),
        ])
    }

    const finish = async () => {
        if (busy || !wordKey || !entry) return
        setBusy('finish')
        if (!(await complete())) {
            fail(null)
            return
        }
        await preloadHome()
        haptic('medium')
        leave(() => {
            const element = wordRef.current
            if (element) {
                launch({ text: entry.text, from: element, to: [wordFlightId(wordKey), SHELF_FLIGHT_ID] })
            }
        })
    }

    const retryCollect = () => {
        setWordKey(null)
        setError('')
    }

    return (
        <div className="mx-auto flex min-h-[calc(100dvh_-_var(--immersive-pad-top)_-_var(--immersive-pad-bottom))] w-full max-w-[40rem] flex-col">
            <header className="grid h-11 grid-cols-[1fr_auto_1fr] items-center">
                <Wordmark />
                <Steps current={STEP_NUMBER[currentStep]} />
                <Button
                    variant="ghost"
                    size="sm"
                    // 集め始めたあとは「ホームへ」が同じ役目になる
                    className={cn('justify-self-end', wordKey && 'invisible')}
                    loading={busy === 'later'}
                    onClick={() => void later()}
                    disabled={!presets && !presetsQuery.isError}
                >
                    あとで
                </Button>
            </header>

            {/* デスクトップは見出しの位置を固定し、紙を替えても目線が動かないようにする */}
            <div className="relative flex flex-1 flex-col justify-center py-5 lg:justify-start lg:pt-[7vh]">
                {presetsQuery.isError && !presets ? (
                    <ErrorState
                        headingLevel="h1"
                        title="見本を読み込めませんでした"
                        onRetry={() => void presetsQuery.refetch()}
                        isRetrying={presetsQuery.isFetching}
                    />
                ) : !presets ? (
                    <PickerSkeleton />
                ) : (
                    <AnimatePresence mode="popLayout" initial={false}>
                        {currentStep === 'choose' && (
                            <motion.section
                                key="choose"
                                className="w-full"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1, transition: TRANSITION.enter }}
                                // 選んだ紙がそのまま広がるので、残りは重ねずにすぐ片付ける
                                exit={{ opacity: 0, transition: TRANSITION.instant }}
                            >
                                <Heading
                                    title="どんな言葉を集めますか"
                                    lead="選んだ形に合わせて項目がそろいます。あとから変えられます。"
                                />
                                <PresetPicker
                                    presets={presets}
                                    selectedId={preset?.id ?? null}
                                    onPick={handlePick}
                                />
                            </motion.section>
                        )}

                        {currentStep === 'flip' && preset && (
                            <Stage key="flip" origin={originRef.current}>
                                <Heading title="裏返すと、意味が出ます" lead={`${preset.name}の見本です。`} />
                                <div className={cn('relative', CARD_BOX)}>
                                    <AnimatePresence mode="popLayout" initial={false}>
                                        <motion.div
                                            key={exampleIndex}
                                            className="h-full w-full"
                                            initial={{ opacity: 0, x: 24 }}
                                            animate={{ opacity: 1, x: 0, transition: SPRING_SURFACE }}
                                            exit={{ opacity: 0, x: -24, transition: TRANSITION.leave }}
                                        >
                                            <ExampleCard preset={preset} example={preset.examples[exampleIndex]} />
                                        </motion.div>
                                    </AnimatePresence>
                                </div>
                                <div className="mt-2 flex items-center gap-1 text-[13px] text-ink-muted">
                                    <span aria-live="polite" className="tabular-nums">
                                        {exampleIndex + 1} / {preset.examples.length}
                                    </span>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => setExampleIndex((index) => (index + 1) % preset.examples.length)}
                                    >
                                        次の見本
                                    </Button>
                                </div>
                                <div className="mt-3 w-full max-w-[24rem]">
                                    <Button size="lg" block haptic="medium" onClick={() => setStep('collect')} data-autofocus>
                                        自分の言葉を集める
                                    </Button>
                                    <Button variant="ghost" block className="mt-1" onClick={goBack}>
                                        選び直す
                                    </Button>
                                </div>
                            </Stage>
                        )}

                        {currentStep === 'collect' && (
                            <Stage key="collect">
                                <Heading
                                    title={wordKey ? '最初の言葉です' : '最初の言葉を集めましょう'}
                                    lead={
                                        wordKey
                                            ? '意味は AI が書き足します。あとから直せます。'
                                            : '最近出会って、気になった言葉はありますか。'
                                    }
                                />
                                <FirstWord
                                    key="first-word"
                                    placeholder={PLACEHOLDERS[preset?.id ?? ''] ?? '気になった言葉'}
                                    word={wordKey ? (entry?.text ?? '') : null}
                                    wordRef={wordRef}
                                    meaning={entry?.meanings[0]?.meaning ?? ''}
                                    example={entry?.meanings[0]?.example ?? ''}
                                    phase={wordKey ? entry?.phase : undefined}
                                    isWriting={isWriting(entry)}
                                    error={error}
                                    isSubmitting={busy === 'collect'}
                                    isFinishing={busy === 'finish'}
                                    onSubmit={(text) => void handleCollect(text)}
                                    onFinish={() => void finish()}
                                    onRetry={retryCollect}
                                    onBack={preset && !wordKey ? goBack : undefined}
                                />
                            </Stage>
                        )}
                    </AnimatePresence>
                )}
                {error && currentStep !== 'collect' && (
                    <p role="alert" className="mt-4 text-center text-[13px] text-danger">
                        {error}
                    </p>
                )}
            </div>
        </div>
    )
}

/** 何枚目の紙か。墨の短い線で示す */
function Steps({ current }: { current: number }) {
    return (
        <div role="img" aria-label={`3つのうち${current}つめ`} className="flex gap-2">
            {[1, 2, 3].map((step) => (
                <span key={step} className="relative block h-2 w-7">
                    <BrushStroke variant="progress" className="absolute inset-0 h-full text-ink/10" />
                    <BrushStroke variant="progress" draw={step <= current} className="absolute inset-0 h-full text-ink" />
                </span>
            ))}
        </div>
    )
}

function Heading({ title, lead }: { title: string; lead: string }) {
    return (
        <div className="mb-5 text-center">
            <h1 className="text-phrase text-xl font-medium lg:text-2xl">{title}</h1>
            <p className="mt-1.5 text-phrase text-[13px] leading-relaxed text-ink-muted">{lead}</p>
        </div>
    )
}

/** 重なった紙の厚みが、紙の下にはみ出る長さ（px） */
const STACK_ROOM = 16
const PAPER_EDGE =
    'drop-shadow(0 0 1px var(--color-line-strong)) drop-shadow(0 4px 12px rgb(29 28 26 / 0.06))'

/**
 * 次の紙。origin があれば、その場所から紙が広がる。無ければ右から送られてくる。
 */
function Stage({ origin, children }: { origin?: DOMRect | null; children: React.ReactNode }) {
    const ref = useRef<HTMLElement>(null)
    // キーボードで進んだときは動かさない
    const [from] = useState(() => (isKeyboardInput() ? null : (origin ?? null)))

    // 押した紙が画面から消えるので、キーボードで来たときはフォーカスをカードへ移す
    // （そのまま Enter で裏返せる）。指やマウスのときは枠を出さない
    useEffect(() => {
        if (!isKeyboardInput()) return
        ref.current?.querySelector<HTMLElement>('[data-flip-card]')?.focus({ preventScroll: true })
    }, [])

    useLayoutEffect(() => {
        const card = ref.current?.querySelector<HTMLElement>('[data-flip-card]')
        if (!from || !card || prefersReducedMotion()) return
        const box = card.getBoundingClientRect()
        const x = from.left + from.width / 2 - (box.left + box.width / 2)
        const y = from.top + from.height / 2 - (box.top + box.height / 2)
        const scale = from.width / box.width
        // 縦横の比が違うぶんは切り抜いておき、紙が上下に開くようにする（文字は潰さない）
        const crop = Math.max(0, (box.height - from.height / scale) / 2)
        const radius = getComputedStyle(card).borderRadius
        const cropped = (top: number, bottom: number) =>
            `inset(${top}px 0px ${bottom}px 0px round ${radius})`
        // 下は、重なった紙の厚みが見えるところまで開く
        const opened = cropped(0, -STACK_ROOM)
        // 切り抜くと紙の影が消えるので、開くあいだは外側の要素で縁を描く
        const holder = card.parentElement
        const reset = () => {
            card.style.transform = ''
            card.style.clipPath = ''
            if (holder) holder.style.filter = ''
        }
        if (holder) holder.style.filter = PAPER_EDGE
        // 最初のコマから、選んだ紙の位置に置く
        card.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
        card.style.clipPath = cropped(crop, crop)
        const animation = animate(
            card,
            { x: [x, 0], y: [y, 0], scale: [scale, 1], clipPath: [cropped(crop, crop), opened] },
            SPRING_SURFACE,
        )
        // 切り抜きが残ると裏返しが平らになるので、着いたら外す
        void animation.then(reset)
        return () => {
            animation.stop()
            reset()
        }
    }, [from])

    return (
        <motion.section
            ref={ref}
            className="flex w-full flex-col items-center"
            // 紙が広がってくるときは、薄くせずにそのまま見せる
            initial={from || isKeyboardInput() ? false : { opacity: 0, x: OFFSET.toast * 4 }}
            animate={{ opacity: 1, x: 0, transition: chromeTransition(SPRING_SURFACE) }}
            exit={{ opacity: 0, x: -OFFSET.toast * 4, transition: chromeTransition(TRANSITION.leave) }}
        >
            {children}
        </motion.section>
    )
}

const STATUS: Partial<Record<CompletionPhase, string>> = {
    saving: 'AI が意味を書いています',
    writing: 'AI が意味を書いています',
    done: '集めました',
    handedOff: '集めました。意味は少し遅れて届きます',
    limited: '集めました。意味はあとで書き足せます',
    failed: '集めました。意味はあとで書き足せます',
    rejected: '保存できませんでした。通信環境を確認してください',
}

/** 長いほど小さくして、意味が紙の中に見えるようにする */
const wordSizeClass = (word: string) => {
    const length = Array.from(word).length
    if (length > 40) return 'text-lg'
    return length > 14 ? 'text-2xl' : 'text-3xl'
}

/** 最初の1語を書く紙。集めると、書いた場所に言葉が残り、その下に意味が書かれていく */
function FirstWord({
    placeholder,
    word,
    wordRef,
    meaning,
    example,
    phase,
    isWriting: writing,
    error,
    isSubmitting,
    isFinishing,
    onSubmit,
    onFinish,
    onRetry,
    onBack,
}: {
    placeholder: string
    /** 集めたあとは、その言葉 */
    word: string | null
    wordRef: React.Ref<HTMLParagraphElement>
    meaning: string
    example: string
    phase: CompletionPhase | undefined
    isWriting: boolean
    error: string
    isSubmitting: boolean
    isFinishing: boolean
    onSubmit: (text: string) => void
    onFinish: () => void
    onRetry: () => void
    onBack?: () => void
}) {
    const [text, setText] = useState('')
    const inputRef = useRef<HTMLInputElement>(null)
    const finishRef = useRef<HTMLButtonElement>(null)
    const isRejected = phase === 'rejected'

    useEffect(() => {
        if (word === null) inputRef.current?.focus({ preventScroll: true })
        else finishRef.current?.focus({ preventScroll: true })
    }, [word])

    const handleSubmit = (event: FormEvent) => {
        event.preventDefault()
        const trimmed = text.trim()
        if (!trimmed) {
            inputRef.current?.focus()
            return
        }
        onSubmit(trimmed)
    }

    return (
        <form onSubmit={handleSubmit} noValidate className="flex w-full flex-col items-center">
            <div
                className={cn(
                    'paper-grain flex flex-col items-center rounded-card border border-line bg-paper-raised px-6 pt-10 text-center shadow-[0_1px_0_#fff,0_2px_0_#e3dfd5,0_4px_0_#fbfaf6,0_5px_0_#e3dfd5,0_10px_24px_rgb(29_28_26_/_0.08)]',
                    CARD_BOX,
                    // 区切りのない長い言葉も、紙の中で折り返す
                    'overflow-y-auto [overflow-wrap:anywhere]',
                )}
            >
                {/* 入力欄と言葉は同じ場所・同じ大きさにして、書いた字がそのまま残るようにする */}
                <div className="flex min-h-16 w-full shrink-0 items-end justify-center">
                    {word === null ? (
                        <input
                            ref={inputRef}
                            aria-label="最初の言葉"
                            value={text}
                            onChange={(event) => setText(event.target.value)}
                            placeholder={placeholder}
                            maxLength={200}
                            autoComplete="off"
                            autoCapitalize="none"
                            enterKeyHint="done"
                            className="w-full bg-transparent text-center font-word text-3xl leading-snug outline-none placeholder:text-ink-faint focus-visible:outline-none"
                        />
                    ) : (
                        <p
                            ref={wordRef}
                            className={cn(
                                'max-w-full break-words font-word leading-snug',
                                wordSizeClass(word),
                            )}
                        >
                            {word}
                        </p>
                    )}
                </div>
                <BrushStroke
                    variant="underline"
                    draw={word === null ? !!text : true}
                    className={cn('mt-1 h-2 w-4/5 shrink-0', word === null ? 'text-ink' : 'text-ink/20')}
                />
                {word === null ? (
                    <p className="mt-8 text-phrase text-[13px] leading-relaxed text-ink-muted">
                        意味や例文は、ここに書き足されます。
                    </p>
                ) : (
                    <InkSequence streaming={writing} writeOnMount>
                        <InkText
                            text={meaning}
                            reserveLines={2}
                            render={inkPhrases}
                            className="mt-5 w-full shrink-0 text-phrase text-lg leading-relaxed"
                        />
                        <InkText
                            text={example}
                            reserveLines={2}
                            className="mt-3 w-full shrink-0 pb-6 text-sm leading-relaxed text-ink-muted"
                        />
                    </InkSequence>
                )}
            </div>

            <p role="status" className={cn('mt-2 min-h-5 text-center text-[13px]', isRejected || error ? 'text-danger' : 'text-ink-muted')}>
                {error || (phase ? STATUS[phase] : '')}
            </p>

            <div className="mt-3 w-full max-w-[24rem]">
                {word === null ? (
                    <Button
                        type="submit"
                        size="lg"
                        block
                        haptic="medium"
                        loading={isSubmitting}
                        disabled={!text.trim()}
                    >
                        集める
                    </Button>
                ) : isRejected ? (
                    <Button size="lg" block onClick={onRetry}>
                        もう一度書く
                    </Button>
                ) : (
                    <Button ref={finishRef} size="lg" block loading={isFinishing} onClick={onFinish}>
                        ホームへ
                    </Button>
                )}
                <Button
                    variant="ghost"
                    block
                    className={cn('mt-1', !onBack && 'invisible')}
                    onClick={onBack}
                >
                    見本に戻る
                </Button>
            </div>
        </form>
    )
}

function PickerSkeleton() {
    return (
        <SkeletonRegion className="w-full">
            <Skeleton className="mx-auto mb-2 h-7 w-56" />
            <Skeleton className="mx-auto mb-5 h-4 w-72" />
            <div data-enter-target className="grid gap-3 rounded-card sm:grid-cols-2">
                {[0, 1, 2, 3].map((key) => (
                    <Skeleton key={key} className="h-28 rounded-card sm:h-40" />
                ))}
            </div>
        </SkeletonRegion>
    )
}
