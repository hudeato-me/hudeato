import { createFileRoute } from '@tanstack/react-router'
import { LuLayers, LuPlus } from 'react-icons/lu'
import { Activity } from '~/components/dashboard/Activity'
import { RecentWordItem } from '~/components/dashboard/RecentWordItem'
import { StatCard } from '~/components/dashboard/StatCard'
import { useCapture } from '~/components/shell/capture-context'
import { PageContainer, PageHeader } from '~/components/shell/Page'
import { Button } from '~/components/ui/Button'
import { EmptyState } from '~/components/ui/EmptyState'
import { ErrorState } from '~/components/ui/ErrorState'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { useDashboard, wordRenderKey } from '~/hooks/use-words'
import { useContentContext } from '~/lib/content-context'

export const Route = createFileRoute('/_content/dashboard')({
    ssr: false,
    component: DashboardPage,
})

function DashboardPage() {
    // コンテキストから単語セットIDと単語セットのリストを取得
    const { selectedWordSetId, wordSets, isWordSetsLoading, openCreateSet } = useContentContext()
    const { openCapture, openWord } = useCapture()

    const {
        data: dashboardData,
        isError,
        isFetching,
        refetch,
    } = useDashboard(selectedWordSetId ?? '', !!selectedWordSetId)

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
        if (isError && !dashboardData) {
            return (
                <ErrorState
                    title="ホームを読み込めませんでした"
                    onRetry={() => void refetch()}
                    isRetrying={isFetching}
                    className="pt-16"
                />
            )
        }
        if (!dashboardData) return <DashboardSkeleton />

        // 次回出題日が来ている言葉の数（一度も解いていない言葉は含まない）
        const due = dashboardData.dueWords ?? 0
        const recentWords = dashboardData.recentWords ?? []

        return (
            <div className="grid gap-5 lg:grid-cols-2 lg:items-start lg:gap-8">
                <div className="min-w-0 space-y-5">
                    <section aria-label="集めた数" className="grid grid-cols-3 gap-3">
                        <StatCard label="言葉" value={dashboardData.totalWords ?? 0} cardClass="bg-paper-raised shadow-paper" />
                        <StatCard label="覚えた" value={dashboardData.masteredWords ?? 0} cardClass="bg-paper-sunken" />
                        <StatCard label="連続日数" value={dashboardData.streak ?? 0} cardClass="bg-wash-strong" />
                    </section>

                    <section className="flex items-center justify-between gap-4 rounded-card border border-line bg-paper-raised px-5 py-4 shadow-paper">
                        <div className="min-w-0">
                            <h2 className="text-sm">復習</h2>
                            <p className="mt-1 text-[13px] text-ink-muted">
                                {due > 0 ? '復習の日が来た言葉' : '復習の日が来た言葉はありません'}
                            </p>
                        </div>
                        <div className={`text-[2rem] leading-none tabular-nums ${due > 0 ? 'text-accent' : 'text-ink-faint'}`}>
                            {due}
                        </div>
                    </section>

                    <Activity timestamps={dashboardData.activityTimestamps ?? []} />
                </div>

                <section className="min-w-0 space-y-2.5">
                    <h2 className="px-1 text-sm text-ink-muted">最近の言葉</h2>
                    {recentWords.length === 0 ? (
                        <EmptyState
                            headingLevel="h3"
                            title="まだ言葉がありません"
                            description="気になった言葉を1つ、集めてみましょう。意味は AI が補います。"
                            action={
                                <Button icon={<LuPlus aria-hidden />} onClick={() => openCapture()}>
                                    言葉を集める
                                </Button>
                            }
                            className="rounded-card border border-dashed border-line-strong py-8"
                        />
                    ) : (
                        recentWords.map((item) => (
                            <RecentWordItem
                                key={wordRenderKey(item.id)}
                                wordId={item.id}
                                word={item.text}
                                meaning={item.meaning ?? '意味未登録'}
                                onClick={() => openWord(item.id)}
                            />
                        ))
                    )}
                </section>
            </div>
        )
    }

    return (
        <PageContainer>
            <PageHeader title="ホーム" desktopOnly />
            {renderContent()}
        </PageContainer>
    )
}

function DashboardSkeleton() {
    return (
        <SkeletonRegion className="grid gap-5 lg:grid-cols-2 lg:items-start lg:gap-8">
            <div className="space-y-5">
                <div className="grid grid-cols-3 gap-3">
                    <Skeleton className="h-[5.5rem] rounded-card" />
                    <Skeleton className="h-[5.5rem] rounded-card" />
                    <Skeleton className="h-[5.5rem] rounded-card" />
                </div>
                <Skeleton className="h-20 rounded-card" />
                <Skeleton className="h-64 rounded-card" />
            </div>
            <div className="space-y-2.5">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-20 rounded-card" />
                <Skeleton className="h-20 rounded-card" />
                <Skeleton className="h-20 rounded-card" />
            </div>
        </SkeletonRegion>
    )
}
