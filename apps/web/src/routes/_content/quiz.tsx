import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { QuizPlay } from '~/components/quiz/QuizPlay'
import { QuizResult } from '~/components/quiz/QuizResult'
import { QuizSkeleton } from '~/components/quiz/QuizSkeleton'
import { useCapture } from '~/components/shell/capture-context'
import { PageContainer } from '~/components/shell/Page'
import type { WordEdit } from '~/components/study/QuickEditDialog'
import { Button } from '~/components/ui/Button'
import { EmptyState } from '~/components/ui/EmptyState'
import { ErrorState } from '~/components/ui/ErrorState'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { useIsDesktop } from '~/hooks/use-media-query'
import { useOnline } from '~/hooks/use-online'
import { useQuizSessionDetail } from '~/hooks/use-quiz'
import { useStudyRecorder } from '~/hooks/use-study'
import { useContentContext } from '~/lib/content-context'
import { prepareQuizDeck, takeQuizDeck } from '~/lib/study/quiz-deck'
import { applyEditToQuestions, questionsToRetry } from '~/lib/study/quiz-session'
import { reviewQuizSettings, studySettings, updateStudySettings, type QuizSettings } from '~/lib/study/settings'
import type { QuizQuestion, QuizSessionItem } from '~/types'

export const Route = createFileRoute('/_content/quiz')({
    ssr: false,
    // session があれば、その回の結果を見る。無ければすぐ出題する。review は「今日の復習」から始めたとき
    validateSearch: (search: Record<string, unknown>): { session?: string; review?: boolean } => ({
        ...(typeof search.session === 'string' && { session: search.session }),
        ...(search.review === true && { review: true }),
    }),
    component: QuizRoute,
})

function QuizRoute() {
    const { selectedWordSetId, isWordSetsLoading, openCreateSet } = useContentContext()
    const { session } = Route.useSearch()

    if (!selectedWordSetId) {
        return isWordSetsLoading ? (
            <QuizSkeleton />
        ) : (
            <EmptyState
                headingLevel="h1"
                title="まだセットがありません"
                description="セットを作って言葉を集めると、クイズで復習できます。"
                action={<Button onClick={openCreateSet}>セットを作る</Button>}
                className="pt-20"
            />
        )
    }

    return session ? (
        <PastResult wordSetId={selectedWordSetId} sessionId={session} />
    ) : (
        // セットを切り替えたら、出題を作り直す
        <QuizRun key={selectedWordSetId} wordSetId={selectedWordSetId} />
    )
}

type Phase =
    | { name: 'loading' }
    | { name: 'error' }
    | { name: 'empty'; settings: QuizSettings }
    | { name: 'playing' | 'result'; run: Run; items: QuizSessionItem[] }

interface Run {
    id: number
    questions: QuizQuestion[]
    settings: QuizSettings
    /** 間違えた問題だけの出し直し。回の結果としては残さない */
    isRetry: boolean
}

const runSettings = (isReview: boolean) =>
    isReview ? reviewQuizSettings(studySettings().quiz) : studySettings().quiz

function QuizRun({ wordSetId }: { wordSetId: string }) {
    const { review: isReview = false } = Route.useSearch()
    const { setImmersive } = useContentContext()
    const navigate = useNavigate()
    const recorder = useStudyRecorder()
    const { openCapture } = useCapture()
    const isDesktop = useIsDesktop()
    const isOnline = useOnline()
    const [phase, setPhase] = useState<Phase>({ name: 'loading' })
    const requestRef = useRef(0)

    const load = useCallback(async () => {
        const request = ++requestRef.current
        const settings = runSettings(isReview)
        setPhase({ name: 'loading' })
        try {
            const deck = await takeQuizDeck(wordSetId, settings, recorder.settled)
            if (request !== requestRef.current) return
            setPhase(
                deck.questions.length === 0
                    ? { name: 'empty', settings }
                    : {
                          name: 'playing',
                          run: { id: request, questions: deck.questions, settings, isRetry: false },
                          items: [],
                      },
            )
        } catch (error) {
            if (request !== requestRef.current) return
            console.error('クイズの問題を作れませんでした:', error)
            setPhase({ name: 'error' })
        }
    }, [wordSetId, isReview, recorder])

    useEffect(() => {
        void load()
        return () => {
            requestRef.current += 1
        }
    }, [load])

    // 通信が戻ったら、押さなくても取り直す
    const isFailed = phase.name === 'error'
    useEffect(() => {
        if (!isFailed) return
        window.addEventListener('online', load)
        return () => window.removeEventListener('online', load)
    }, [isFailed, load])

    const isImmersive =
        phase.name === 'playing' || phase.name === 'loading' || (phase.name === 'result' && !isDesktop)
    useEffect(() => {
        setImmersive(isImmersive)
        return () => setImmersive(false)
    }, [isImmersive, setImmersive])

    const backToStudy = () => void navigate({ to: '/study' })

    if (phase.name === 'loading') return <QuizSkeleton />

    if (phase.name === 'error') {
        return (
            <ErrorState
                headingLevel="h1"
                title={isOnline ? '問題を作れませんでした' : 'オフラインです'}
                description={
                    isOnline
                        ? '通信環境を確認して、もう一度お試しください。'
                        : 'つながると、クイズを始められます。'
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

    if (phase.name === 'empty') {
        const isNarrowed = phase.settings.scope === 'unanswered'
        return (
            <EmptyState
                headingLevel="h1"
                title={isNarrowed ? 'まだ覚えていない言葉は、残っていません' : '4択を作るには、言葉が4つ必要です'}
                description={
                    isNarrowed
                        ? 'すべての言葉から出すと、覚えた言葉も確かめられます。'
                        : '意味の入った言葉が4つ集まると、クイズを作れます。'
                }
                action={
                    isNarrowed ? (
                        <Button
                            onClick={() => {
                                updateStudySettings('quiz', { scope: 'all' })
                                void load()
                            }}
                        >
                            すべての言葉から出す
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

    const { run, items } = phase

    const finish = (answered: QuizSessionItem[]) => {
        const { settings } = run
        if (!run.isRetry) {
            recorder.record({
                kind: 'session',
                setId: wordSetId,
                body: {
                    scope: settings.scope,
                    direction: settings.direction,
                    timeLimitSeconds: settings.timeLimit,
                    items: answered,
                },
            })
        }
        setPhase({ name: 'result', run, items: [...answered] })
        // 次の回は、押した瞬間に出せるように作っておく
        prepareQuizDeck(wordSetId, runSettings(isReview), recorder.settled).catch(() => {})
    }

    if (phase.name === 'playing') {
        return (
            <QuizPlay
                key={run.id}
                wordSetId={wordSetId}
                questions={run.questions}
                direction={run.settings.direction}
                timeLimit={run.settings.timeLimit}
                onAnswer={({ wordId, meaningId, correct }) =>
                    recorder.record({ kind: 'answer', setId: wordSetId, body: { wordId, meaningId, correct } })
                }
                onFinish={finish}
                onQuit={backToStudy}
                onEdited={(edit: WordEdit) =>
                    setPhase((current) =>
                        current.name === 'playing'
                            ? {
                                  ...current,
                                  run: {
                                      ...current.run,
                                      questions: applyEditToQuestions(
                                          current.run.questions,
                                          edit,
                                          current.run.settings.direction,
                                      ),
                                  },
                              }
                            : current,
                    )
                }
            />
        )
    }

    const missed = items.filter((item) => !item.correct).length
    const next = { label: '次のクイズへ', onAction: () => void load() }
    const retry = {
        label: `まちがえた${missed}問をもう一度`,
        onAction: () => {
            const id = ++requestRef.current
            setPhase({
                name: 'playing',
                run: { ...run, id, questions: questionsToRetry(run.questions, items), isRetry: true },
                items: [],
            })
        },
    }

    return (
        <PageContainer>
            <QuizResult
                wordSetId={wordSetId}
                title={run.isRetry ? 'もう一度の結果' : '今回の結果'}
                items={items}
                direction={run.settings.direction}
                primary={missed > 0 ? retry : next}
                secondary={missed > 0 ? next : undefined}
                back={{ label: '学習に戻る', onAction: backToStudy }}
            />
        </PageContainer>
    )
}

function PastResult({ wordSetId, sessionId }: { wordSetId: string; sessionId: string }) {
    const { setImmersive } = useContentContext()
    const navigate = useNavigate()
    const isDesktop = useIsDesktop()
    const detail = useQuizSessionDetail(wordSetId, sessionId)
    const backToStudy = () => void navigate({ to: '/study' })

    const isImmersive = !isDesktop && !!detail.data
    useEffect(() => {
        setImmersive(isImmersive)
        return () => setImmersive(false)
    }, [isImmersive, setImmersive])

    return (
        <PageContainer>
            {detail.data ? (
                <QuizResult
                    wordSetId={wordSetId}
                    title={`${new Date(detail.data.createdAt).toLocaleDateString('ja-JP', { month: 'long', day: 'numeric' })}の結果`}
                    items={detail.data.items}
                    direction={detail.data.direction}
                    primary={{ label: '学習に戻る', onAction: backToStudy }}
                />
            ) : detail.isError ? (
                <ErrorState
                    headingLevel="h1"
                    title="結果を読み込めませんでした"
                    onRetry={() => void detail.refetch()}
                    isRetrying={detail.isFetching}
                    secondaryAction={
                        <Button variant="ghost" onClick={backToStudy}>
                            学習に戻る
                        </Button>
                    }
                    className="pt-20"
                />
            ) : (
                <SkeletonRegion className="space-y-3 pt-4">
                    <Skeleton className="h-32 rounded-card" />
                    <Skeleton className="h-16 rounded-card" />
                    <Skeleton className="h-16 rounded-card" />
                </SkeletonRegion>
            )}
        </PageContainer>
    )
}
