import type { QuizDirection, StudySummaryResponse } from '@hudeato/schema'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState, type ReactNode } from 'react'
import { LuChevronRight, LuGalleryHorizontalEnd, LuListChecks, LuSlidersHorizontal } from 'react-icons/lu'
import { useCapture } from '~/components/shell/capture-context'
import { PageContainer, PageHeader } from '~/components/shell/Page'
import { RatioStroke } from '~/components/study/RatioStroke'
import { StudySettingsSheet, type StudyMode } from '~/components/study/StudySettingsSheet'
import { Button } from '~/components/ui/Button'
import { EmptyState } from '~/components/ui/EmptyState'
import { ErrorState } from '~/components/ui/ErrorState'
import { HapticButton, HapticOverlay } from '~/components/ui/haptic'
import { IconButton } from '~/components/ui/IconButton'
import { Kbd } from '~/components/ui/Kbd'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { useHotkeys } from '~/hooks/use-hotkeys'
import { useQuizSessions } from '~/hooks/use-quiz'
import { useStudyRecorder, useStudySummary } from '~/hooks/use-study'
import { useContentContext } from '~/lib/content-context'
import { primeQuizSound } from '~/lib/quiz-sound'
import { dropQuizDecks, prepareQuizDeck } from '~/lib/study/quiz-deck'
import { QUIZ_MIN_WORDS, reviewQuizSettings, useStudySettings, type StudySettings } from '~/lib/study/settings'

export const Route = createFileRoute('/_content/study')({
    ssr: false,
    component: StudyPage,
})

const DIRECTION_LABEL: Record<QuizDirection, string> = {
    wordToMeaning: '言葉 → 意味',
    meaningToWord: '意味 → 言葉',
}

const describeQuiz = ({ quiz }: StudySettings) =>
    [
        DIRECTION_LABEL[quiz.direction],
        `${quiz.count}問`,
        `${quiz.timeLimit}秒`,
        quiz.scope === 'unanswered' && 'まだの言葉',
    ]
        .filter(Boolean)
        .join('・')

const describeCards = ({ cards }: StudySettings) =>
    [DIRECTION_LABEL[cards.direction], cards.scope === 'unmastered' ? 'まだの言葉' : 'すべて'].join('・')

function StudyPage() {
    const { selectedWordSetId, isWordSetsLoading, openCreateSet } = useContentContext()

    if (!selectedWordSetId && !isWordSetsLoading) {
        return (
            <EmptyState
                headingLevel="h1"
                title="まだセットがありません"
                description="セットを作って言葉を集めると、ここで復習できます。"
                action={<Button onClick={openCreateSet}>セットを作る</Button>}
                className="pt-20"
            />
        )
    }

    return <StudyHome wordSetId={selectedWordSetId ?? ''} />
}

function StudyHome({ wordSetId }: { wordSetId: string }) {
    const navigate = useNavigate()
    const settings = useStudySettings()
    const summary = useStudySummary(wordSetId)
    const recorder = useStudyRecorder()
    const [settingsMode, setSettingsMode] = useState<StudyMode | null>(null)

    const total = summary.data?.totalWords ?? 0
    const canQuiz = total >= QUIZ_MIN_WORDS
    const canFlip = total > 0

    // 始めた瞬間に1問目が出るよう、先に問題を作っておく
    useEffect(() => {
        if (!wordSetId || !canQuiz) return
        dropQuizDecks()
        // 「復習を始める」と「4択クイズ」の両方のぶん。範囲が同じなら1回だけ作る
        for (const quiz of [reviewQuizSettings(settings.quiz), settings.quiz]) {
            prepareQuizDeck(wordSetId, quiz, recorder.settled).catch(() => {})
        }
    }, [wordSetId, canQuiz, settings.quiz, summary.data, recorder])

    const start = (mode: StudyMode, review = false) => {
        const search = review ? { review } : {}
        if (mode === 'quiz') {
            if (!canQuiz) return
            // 時間切れの音は指が触れていなくても鳴らすので、ここで音の準備をする
            primeQuizSound()
            void navigate({ to: '/quiz', search })
            return
        }
        if (canFlip) void navigate({ to: '/cards', search })
    }

    useHotkeys({
        // Enter は紙の上の主なボタンと同じ
        enter: () => start('quiz', true),
        q: () => start('quiz'),
        c: () => start('cards'),
    })

    return (
        <PageContainer>
            <PageHeader title="学習" desktopOnly />
            <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-10">
                <div className="space-y-3">
                    <TodaySheet
                        summary={summary.data}
                        isError={summary.isError}
                        isFetching={summary.isFetching}
                        onRetry={() => void summary.refetch()}
                        settingsLabel={describeQuiz({ ...settings, quiz: reviewQuizSettings(settings.quiz) })}
                        onStart={() => start('quiz', true)}
                        onFlip={() => start('cards', true)}
                    />
                    <ModeRow
                        title="4択クイズ"
                        detail={describeQuiz(settings)}
                        icon={<LuListChecks aria-hidden />}
                        shortcut="Q"
                        disabled={!canQuiz}
                        onStart={() => start('quiz')}
                        onSettings={() => setSettingsMode('quiz')}
                    />
                    <ModeRow
                        title="単語帳"
                        detail={describeCards(settings)}
                        icon={<LuGalleryHorizontalEnd aria-hidden />}
                        shortcut="C"
                        disabled={!canFlip}
                        onStart={() => start('cards')}
                        onSettings={() => setSettingsMode('cards')}
                    />
                </div>
                <RecentQuizzes wordSetId={wordSetId} />
            </div>
            <StudySettingsSheet mode={settingsMode} onClose={() => setSettingsMode(null)} onStart={start} />
        </PageContainer>
    )
}

const SHEET_CLASS =
    'paper-grain flex min-h-[22rem] flex-col rounded-card border border-line bg-paper-raised p-6 shadow-[0_1px_0_#fff,0_2px_0_#e3dfd5,0_4px_0_#fbfaf6,0_5px_0_#e3dfd5,0_10px_24px_rgb(29_28_26_/_0.08)] lg:min-h-[24rem] lg:p-10'

/** 今日取り組むぶんを1枚にまとめ、開いてすぐ始められるようにする */
function TodaySheet({
    summary,
    isError,
    isFetching,
    onRetry,
    settingsLabel,
    onStart,
    onFlip,
}: {
    summary: StudySummaryResponse | undefined
    isError: boolean
    isFetching: boolean
    onRetry: () => void
    settingsLabel: string
    onStart: () => void
    onFlip: () => void
}) {
    const { openCapture } = useCapture()

    if (!summary) {
        return isError ? (
            <section className={SHEET_CLASS}>
                <ErrorState
                    title="今日の復習を読み込めませんでした"
                    onRetry={onRetry}
                    isRetrying={isFetching}
                    className="m-auto py-0"
                />
            </section>
        ) : (
            <SkeletonRegion className={SHEET_CLASS}>
                <Skeleton className="h-4 w-20" />
                <Skeleton className="mt-3 h-12 w-40" />
                <Skeleton className="mt-8 h-7 w-3/4" />
                <Skeleton className="mt-3 h-7 w-1/2" />
                <Skeleton className="mt-auto h-13 rounded-full" />
            </SkeletonRegion>
        )
    }

    if (summary.totalWords === 0) {
        return (
            <section className={SHEET_CLASS}>
                <EmptyState
                    title="復習する言葉は、これから"
                    description="気になった言葉を集めると、ここに今日の復習が並びます。"
                    action={<Button onClick={() => openCapture()}>言葉を集める</Button>}
                    className="m-auto py-0"
                />
            </section>
        )
    }

    const { dueWords, newWords } = summary
    const missing = QUIZ_MIN_WORDS - summary.totalWords
    const startLabel = dueWords > 0 ? '復習を始める' : newWords > 0 ? '解きはじめる' : '先の言葉も解いておく'
    const isPrimary = dueWords > 0 || newWords > 0
    // 並べる言葉は、掲げる数と同じ対象。数が無いときは先に解いておける言葉を見せる
    const counted = dueWords > 0 ? dueWords : newWords
    const rest = Math.max(0, counted - summary.nextWords.length)
    const listLabel = dueWords > 0 ? '復習する言葉' : newWords > 0 ? 'はじめて解く言葉' : 'この先の言葉'

    return (
        <section className={SHEET_CLASS} aria-labelledby="today-heading">
            {missing > 0 ? (
                <>
                    <h2 id="today-heading" className="text-sm text-ink-muted">
                        今日の復習
                    </h2>
                    <p className="text-phrase mt-2 text-xl leading-relaxed text-ink">
                        4択クイズは、あと{missing}語で作れます
                    </p>
                </>
            ) : dueWords > 0 ? (
                <>
                    <h2 id="today-heading" className="text-sm text-ink-muted">
                        今日の復習
                    </h2>
                    <p className="mt-1 text-ink">
                        <span className="text-6xl font-medium tabular-nums">{dueWords}</span>
                        <span className="ml-2 text-lg">語</span>
                    </p>
                </>
            ) : newWords > 0 ? (
                <h2 id="today-heading" className="text-phrase text-2xl leading-relaxed text-ink">
                    {/* 文節で折り返す */}
                    <span className="inline-block">はじめて解く言葉が、</span>
                    <span className="inline-block tabular-nums">{newWords}語あります</span>
                </h2>
            ) : (
                <>
                    <h2 id="today-heading" className="text-sm text-ink-muted">
                        今日の復習
                    </h2>
                    <p className="text-phrase mt-2 text-xl leading-relaxed text-ink">今日のぶんは、もう済んでいます</p>
                </>
            )}

            <div className="my-5 flex min-h-0 flex-1 flex-col justify-center gap-2">
                {counted === 0 && missing <= 0 && (
                    <p aria-hidden="true" className="text-[13px] text-ink-muted">
                        {listLabel}
                    </p>
                )}
                <ul aria-label={listLabel} className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
                    {summary.nextWords.map((word) => (
                        <li key={word.id} className="max-w-full truncate font-word text-xl text-ink-soft lg:text-2xl">
                            {word.text}
                        </li>
                    ))}
                    {rest > 0 && <li className="text-[13px] text-ink-muted">ほか{rest}語</li>}
                </ul>
            </div>
            {/* 大きな数の言葉と混ざらないよう、まだの言葉は並びの下に分けて書く */}
            {missing <= 0 && dueWords > 0 && newWords > 0 && (
                <p className="mb-3 text-center text-[13px] text-ink-muted lg:text-left">はじめて解く {newWords}語</p>
            )}

            {missing > 0 ? (
                <div className="flex flex-col gap-2 lg:flex-row">
                    <Button size="lg" onClick={() => openCapture()} className="lg:min-w-56">
                        言葉を集める
                    </Button>
                    <Button size="lg" variant="secondary" onClick={onFlip}>
                        単語帳でめくる
                    </Button>
                </div>
            ) : (
                <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-4">
                    <Button
                        size="lg"
                        variant={isPrimary ? 'primary' : 'secondary'}
                        haptic="medium"
                        onClick={onStart}
                        className="lg:min-w-56"
                    >
                        {startLabel}
                        <Kbd combo="enter" inverse={isPrimary} />
                    </Button>
                    <p className="text-center text-[13px] text-ink-muted">4択・{settingsLabel}</p>
                </div>
            )}
        </section>
    )
}

function ModeRow({
    title,
    detail,
    icon,
    shortcut,
    disabled,
    onStart,
    onSettings,
}: {
    title: string
    detail: string
    icon: ReactNode
    shortcut: string
    disabled: boolean
    onStart: () => void
    onSettings: () => void
}) {
    return (
        <div className="flex items-center rounded-card border border-line bg-paper-raised pr-2">
            <HapticButton
                onClick={onStart}
                disabled={disabled}
                className="flex min-w-0 flex-1 items-center gap-4 rounded-l-card py-4 pl-4 pr-2 text-left transition-colors hover:bg-wash active:bg-wash-strong disabled:pointer-events-none disabled:opacity-45"
            >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-wash text-xl text-ink">
                    {icon}
                </span>
                <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[15px] font-medium text-ink">
                        {title}
                        <Kbd>{shortcut}</Kbd>
                    </span>
                    <span className="block truncate text-[13px] text-ink-muted">{detail}</span>
                </span>
            </HapticButton>
            <IconButton label={`${title}の設定`} icon={<LuSlidersHorizontal />} onClick={onSettings} />
        </div>
    )
}

const SHOWN_SESSIONS = 5

const dayLabel = (timestamp: number) => {
    const date = new Date(timestamp)
    const today = new Date()
    const time = date.toLocaleTimeString('ja-JP', { hour: 'numeric', minute: '2-digit' })
    if (date.toDateString() === today.toDateString()) return `今日 ${time}`
    return `${date.getMonth() + 1}月${date.getDate()}日 ${time}`
}

function RecentQuizzes({ wordSetId }: { wordSetId: string }) {
    const sessions = useQuizSessions(wordSetId)

    return (
        <section aria-labelledby="recent-heading" className="mt-8 lg:mt-0">
            <h2 id="recent-heading" className="mb-2 px-1 text-sm text-ink-muted">
                最近のクイズ
            </h2>
            {sessions.data ? (
                sessions.data.length === 0 ? (
                    <p className="border-t border-line px-1 py-4 text-[13px] leading-relaxed text-ink-muted">
                        解いたクイズの結果は、ここに残ります。
                    </p>
                ) : (
                    <ul className="divide-y divide-line border-t border-line">
                        {sessions.data.slice(0, SHOWN_SESSIONS).map((session) => (
                            <li key={session.id}>
                                <Link
                                    to="/quiz"
                                    search={{ session: session.id }}
                                    className="relative flex items-center gap-3 px-1 py-3 transition-colors hover:bg-wash active:bg-wash-strong"
                                >
                                    <span className="w-16 shrink-0">
                                        <span className="block text-[15px] tabular-nums text-ink">
                                            {session.correctCount}
                                            <span className="text-ink-muted"> / {session.totalCount}</span>
                                        </span>
                                        <RatioStroke
                                            ratio={session.correctCount / session.totalCount}
                                            className="h-1.5"
                                        />
                                    </span>
                                    <span className="min-w-0 flex-1 text-[13px] text-ink-muted">
                                        <span className="block truncate">{dayLabel(session.createdAt)}</span>
                                        <span className="block truncate">{DIRECTION_LABEL[session.direction]}</span>
                                    </span>
                                    <LuChevronRight aria-hidden className="shrink-0 text-ink-muted" />
                                    <HapticOverlay />
                                </Link>
                            </li>
                        ))}
                    </ul>
                )
            ) : sessions.isError ? (
                <div className="border-t border-line px-1 py-4 text-[13px] text-ink-muted">
                    結果を読み込めませんでした。
                    <Button variant="ghost" size="sm" onClick={() => void sessions.refetch()}>
                        もう一度読み込む
                    </Button>
                </div>
            ) : (
                <SkeletonRegion className="space-y-2">
                    <Skeleton className="h-14" />
                    <Skeleton className="h-14" />
                </SkeletonRegion>
            )}
        </section>
    )
}
