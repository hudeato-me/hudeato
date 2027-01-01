import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { LuCloudOff, LuLayers } from 'react-icons/lu'
import { Activity } from '~/components/dashboard/Activity'
import { RecentWordItem } from '~/components/dashboard/RecentWordItem'
import { TodayCard } from '~/components/home/TodayCard'
import { WordCascade } from '~/components/home/WordCascade'
import { BrushStroke } from '~/components/motion/BrushStroke'
import { useCapture } from '~/components/shell/capture-context'
import { PageContainer, PageHeader } from '~/components/shell/Page'
import { Button } from '~/components/ui/Button'
import { EmptyState } from '~/components/ui/EmptyState'
import { ErrorState } from '~/components/ui/ErrorState'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { useDashboard, useWordTexts, wordRenderKey } from '~/hooks/use-words'
import { useContentContext } from '~/lib/content-context'

export const Route = createFileRoute('/_content/dashboard')({
    ssr: false,
    component: DashboardPage,
})

const RECENT_COUNT = 6

// デスクトップは左に「今日」と記録、右に言葉の紙。スマホは上から今日・紙・最近・記録の順に並べる
const LAYOUT = 'flex flex-col gap-5 lg:grid lg:grid-cols-[21rem_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr] lg:gap-x-8'
const PAPER_HEIGHT = 'h-[22rem] lg:h-[clamp(27rem,calc(100dvh-17rem),40rem)]'

function DashboardPage() {
    const { selectedWordSetId, wordSets, isWordSetsLoading, openCreateSet } = useContentContext()
    const { openCapture, openWord } = useCapture()
    const setId = selectedWordSetId ?? ''
    const selectedSet = wordSets.find((set) => set.id === selectedWordSetId)

    const { data, isError, isFetching, fetchStatus, refetch } = useDashboard(setId, !!setId)
    const texts = useWordTexts(setId)
    const [overflow, setOverflow] = useState(0)

    const renderContent = () => {
        if (!isWordSetsLoading && wordSets.length === 0) {
            return (
                <EmptyState
                    icon={<LuLayers />}
                    title="セットを作って、言葉を集めはじめましょう"
                    description="読書、仕事、旅先。出会う場所ごとに分けておくと、あとで思い出しやすくなります。"
                    action={<Button onClick={openCreateSet}>セットを作る</Button>}
                    className="pt-16"
                />
            )
        }
        if (!data && fetchStatus === 'paused') {
            return (
                <ErrorState
                    icon={<LuCloudOff />}
                    title="オフラインです"
                    description="通信が戻ると、自動で読み込みます。"
                    onRetry={() => void refetch()}
                    className="pt-16"
                />
            )
        }
        if (isError && !data) {
            return (
                <ErrorState
                    title="ホームを読み込めませんでした"
                    onRetry={() => void refetch()}
                    isRetrying={isFetching}
                    className="pt-16"
                />
            )
        }
        if (!data) return <DashboardSkeleton />

        const total = data.totalWords ?? 0
        const mastered = data.masteredWords ?? 0
        const recentWords = (data.recentWords ?? []).slice(0, RECENT_COUNT)
        const dueInSet = data.dueWordsInSet ?? 0
        // 紙に置けなかった分と、まとめて取る上限より古い分
        const notOnPaper = overflow + Math.max(0, (selectedSet?.wordCount ?? 0) - (texts.data?.length ?? 0))
        const today = new Date().toDateString()
        const collectedToday = (data.activityTimestamps ?? []).filter(
            (timestamp) => new Date(timestamp).toDateString() === today,
        ).length

        return (
            <div className={LAYOUT}>
                <div className="lg:col-start-1 lg:row-start-1">
                    <TodayCard
                        setName={selectedSet?.name ?? ''}
                        due={dueInSet}
                        fresh={data.newWordsInSet ?? 0}
                        dueElsewhere={Math.max(0, (data.dueWords ?? 0) - dueInSet)}
                        wordCount={selectedSet?.wordCount ?? recentWords.length}
                        streak={data.streak ?? 0}
                        collectedToday={collectedToday}
                        onCollect={() => openCapture()}
                    />
                </div>

                <section aria-labelledby="cascade-heading" className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
                    <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
                        <h2 id="cascade-heading" className="text-sm text-ink-muted">
                            集めた言葉
                        </h2>
                        {(texts.data?.length ?? 0) > 0 && (
                            <Link
                                to="/list"
                                className="-my-3 py-3 text-[13px] text-accent underline-offset-4 hover:underline"
                            >
                                {notOnPaper > 0 ? `ほか${notOnPaper.toLocaleString()}語も一覧で見る` : '一覧で見る'}
                            </Link>
                        )}
                    </div>
                    <div
                        className={`paper-grain overflow-hidden rounded-card border border-line bg-paper-raised shadow-paper ${PAPER_HEIGHT}`}
                    >
                        {texts.data && texts.data.length > 0 ? (
                            <WordCascade
                                key={setId}
                                setId={setId}
                                items={texts.data}
                                onOpen={openWord}
                                onOverflow={setOverflow}
                                className="h-full"
                            />
                        ) : texts.data ? (
                            <EmptyPaper />
                        ) : texts.isError ? (
                            <ErrorState
                                title="言葉を読み込めませんでした"
                                onRetry={() => void texts.refetch()}
                                isRetrying={texts.isFetching}
                                className="h-full"
                            />
                        ) : null}
                    </div>
                </section>

                {recentWords.length > 0 && (
                    <section aria-labelledby="recent-heading" className="min-w-0 lg:col-start-2 lg:row-start-3">
                        <h2 id="recent-heading" className="mb-2 px-1 text-sm text-ink-muted">
                            最近の言葉
                        </h2>
                        <ul className="grid grid-cols-1 overflow-hidden rounded-card border border-line bg-paper-raised shadow-paper sm:grid-cols-2">
                            {recentWords.map((item) => (
                                <li key={wordRenderKey(item.id)} className="min-w-0 border-b border-line sm:odd:border-r">
                                    <RecentWordItem
                                        wordId={item.id}
                                        word={item.text}
                                        meaning={item.meaning ?? '意味はまだありません'}
                                        onClick={() => openWord(item.id)}
                                    />
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-span-2 lg:row-start-2">
                    {total > 0 && <Mastery total={total} mastered={mastered} />}
                    <Activity timestamps={data.activityTimestamps ?? []} />
                </div>
            </div>
        )
    }

    return (
        <PageContainer width="wide">
            <PageHeader title="ホーム" desktopOnly />
            {renderContent()}
        </PageContainer>
    )
}

/** 覚えた割合を一筆の長さで見せる */
function Mastery({ total, mastered }: { total: number; mastered: number }) {
    return (
        <section className="rounded-card border border-line bg-paper-raised px-4 py-3.5 shadow-paper">
            <h2 className="flex items-baseline justify-between gap-3 text-sm">
                覚えた言葉
                <span className="text-[13px] text-ink-muted tabular-nums">
                    <span className="text-lg text-ink">{mastered.toLocaleString()}</span> / {total.toLocaleString()}語
                </span>
            </h2>
            <div className="relative mt-2 h-2.5">
                <BrushStroke variant="progress" className="absolute inset-0 h-full w-full text-wash-strong" />
                <BrushStroke
                    variant="progress"
                    progress={total > 0 ? mastered / total : 0}
                    className="absolute inset-0 h-full w-full text-success"
                />
            </div>
            <p className="mt-1.5 text-xs text-ink-muted">すべてのセットの合計</p>
        </section>
    )
}

/** まだ言葉の無い紙。置かれる言葉の姿を薄く見せる */
function EmptyPaper() {
    return (
        <div className="flex h-full flex-col items-center justify-center gap-5 px-6 text-center">
            <div aria-hidden="true" className="flex items-start gap-6 font-brush text-3xl text-ink-faint">
                <span className="[writing-mode:vertical-rl]">木漏れ日</span>
                <span className="mt-8 [writing-mode:vertical-rl]">花筏</span>
                <span className="mt-3 [writing-mode:vertical-rl]">朝凪</span>
            </div>
            <p className="text-sm text-ink-muted">集めた言葉は、この紙に置かれていきます</p>
        </div>
    )
}

function DashboardSkeleton() {
    return (
        <SkeletonRegion className={LAYOUT}>
            <Skeleton className="h-64 rounded-card lg:col-start-1 lg:row-start-1" />
            <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
                <Skeleton className="mb-2 h-5 w-24" />
                <Skeleton className={`rounded-card ${PAPER_HEIGHT}`} />
            </div>
            <div className="space-y-5 lg:col-start-1 lg:row-span-2 lg:row-start-2">
                <Skeleton className="h-[5.5rem] rounded-card" />
                <Skeleton className="h-64 rounded-card" />
            </div>
        </SkeletonRegion>
    )
}
