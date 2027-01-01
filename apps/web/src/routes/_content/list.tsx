import { createFileRoute } from '@tanstack/react-router'
import { useState, useMemo } from 'react'
import { LuBookOpen, LuLayers, LuPlus, LuSearch, LuSearchX, LuSparkles } from 'react-icons/lu'
import { useCapture } from '~/components/shell/capture-context'
import { PageContainer, PageHeader } from '~/components/shell/Page'
import { Button } from '~/components/ui/Button'
import { EmptyState } from '~/components/ui/EmptyState'
import { ErrorState } from '~/components/ui/ErrorState'
import { HapticButton } from '~/components/ui/haptic'
import { SegmentedControl } from '~/components/ui/SegmentedControl'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { TextField } from '~/components/ui/TextField'
import { useWords, useCompleteWord } from '~/hooks/use-words'
import { useContentContext } from '~/lib/content-context'
import { haptic } from '~/lib/haptic'
import type { Word } from '~/types'

export const Route = createFileRoute('/_content/list')({
    ssr: false,
    component: WordsPage,
})

type FilterType = 'all' | 'mastered' | 'unmastered'

function WordsPage() {
    // コンテキストから単語セットIDを取得
    const { selectedWordSetId, wordSets, isWordSetsLoading, openCreateSet } = useContentContext()
    const { openCapture, openWord } = useCapture()

    const {
        data: words,
        isError,
        isFetching,
        refetch,
    } = useWords(selectedWordSetId ?? '', !!selectedWordSetId)
    // AI補完失敗時の再試行（空欄のみ補完）。送信中は再試行ボタンを無効化して連打を防ぐ
    const { mutate: retryCompletion, isPending: isRetryPending } = useCompleteWord(selectedWordSetId ?? '')

    const [searchQuery, setSearchQuery] = useState('')
    const [filterType, setFilterType] = useState<FilterType>('all')

    // filteredWordsはドロワーが開いても再計算されない
    const filteredWords = useMemo(() => {
        // 検索クエリを小文字に変換
        const normalizedQuery = searchQuery ? searchQuery.toLowerCase() : ''
        return (words ?? []).filter((word: Word) => {
            // allだったらそのまま
            // masterdだったら未習得の単語を除外
            if (filterType === 'mastered' && !word.isMastered) return false
            // unmasterdだったら習得済みの単語を除外
            if (filterType === 'unmastered' && word.isMastered) return false

            // 検索欄に文字が入っていたら
            if (normalizedQuery) {
                // 単語、意味、複数の意味を小文字に変換
                const searchTarget = `${word.text} ${word.meanings?.map((m) => m.meaning).join(' ') ?? ''}`.toLowerCase()
                // 検索欄の文字が含まれていなかったら除外
                if (!searchTarget.includes(normalizedQuery)) {
                    return false
                }
            }

            return true
        })
    }, [words, searchQuery, filterType])

    const renderWords = () => {
        if (!isWordSetsLoading && wordSets.length === 0) {
            return (
                <EmptyState
                    icon={<LuLayers />}
                    title="まだセットがありません"
                    description="セットを作ると、言葉を集めて一覧できるようになります。"
                    action={<Button onClick={openCreateSet}>セットを作る</Button>}
                />
            )
        }
        if (isError && !words) {
            return (
                <ErrorState
                    title="言葉を読み込めませんでした"
                    onRetry={() => void refetch()}
                    isRetrying={isFetching}
                />
            )
        }
        if (!words) {
            return (
                <SkeletonRegion className="grid gap-2.5 lg:grid-cols-2">
                    {Array.from({ length: 6 }, (_, index) => (
                        <Skeleton key={index} className="h-[4.75rem] rounded-card" />
                    ))}
                </SkeletonRegion>
            )
        }
        if (words.length === 0) {
            return (
                <EmptyState
                    icon={<LuBookOpen />}
                    title="まだ言葉がありません"
                    description="気になった言葉を1つ、集めてみましょう。意味は AI が補います。"
                    action={
                        <Button icon={<LuPlus aria-hidden />} onClick={() => openCapture()}>
                            言葉を集める
                        </Button>
                    }
                />
            )
        }
        if (filteredWords.length === 0) {
            const query = searchQuery.trim()
            return (
                <EmptyState
                    icon={<LuSearchX />}
                    title={query ? `「${query}」に合う言葉はありません` : 'この条件の言葉はありません'}
                    action={
                        query ? (
                            <Button icon={<LuPlus aria-hidden />} onClick={() => openCapture({ text: query })}>
                                「{query}」を集める
                            </Button>
                        ) : undefined
                    }
                    secondaryAction={
                        <Button
                            variant="ghost"
                            onClick={() => {
                                setSearchQuery('')
                                setFilterType('all')
                            }}
                        >
                            条件を消す
                        </Button>
                    }
                />
            )
        }

        return (
            <ul className="grid gap-2.5 lg:grid-cols-2">
                {filteredWords.map((word: Word) => {
                    const mainMeaning = word.meanings?.[0]?.meaning || '意味未登録'
                    const partOfSpeech = word.meanings?.[0]?.partOfSpeech
                    const isCompleting = word.completionStatus === 'pending'
                    const isCompletionFailed = word.completionStatus === 'failed'

                    return (
                        // カード遷移と再試行は兄弟のネイティブボタンにする
                        // （インタラクティブ要素の入れ子はフォーカス/操作が曖昧になるため）
                        <li key={word.id} className="relative min-w-0">
                            <HapticButton
                                onClick={() => {
                                    haptic('medium')
                                    openWord(word.id)
                                }}
                                className="flex h-full w-full items-center justify-between gap-3 rounded-card border border-line bg-paper-raised px-4 py-3.5 text-left shadow-paper transition-[transform,background-color] hover:bg-paper-sunken active:scale-[0.99] motion-reduce:active:scale-100"
                            >
                                <div className={`flex min-w-0 flex-col gap-1 ${isCompletionFailed ? 'pr-20' : ''}`}>
                                    <div className="flex items-baseline gap-2">
                                        <span className="truncate font-word text-lg leading-snug">
                                            {word.text}
                                        </span>
                                        {partOfSpeech && (
                                            <span className="shrink-0 text-xs text-ink-muted">
                                                {partOfSpeech}
                                            </span>
                                        )}
                                    </div>
                                    {isCompleting ? (
                                        <span className="flex items-center gap-1.5 text-sm leading-snug text-accent motion-safe:animate-pulse">
                                            <LuSparkles aria-hidden className="shrink-0" />
                                            AI が補完しています
                                        </span>
                                    ) : isCompletionFailed ? (
                                        <span className="text-sm leading-snug text-danger">
                                            補完に失敗しました
                                        </span>
                                    ) : (
                                        <span className="truncate text-sm leading-snug text-ink-muted">
                                            {mainMeaning}
                                        </span>
                                    )}
                                </div>

                                {word.isMastered && (
                                    <span className="shrink-0 rounded-full bg-success-soft px-2.5 py-1 text-xs text-success">
                                        覚えた
                                    </span>
                                )}
                            </HapticButton>
                            {isCompletionFailed && (
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    disabled={isRetryPending}
                                    haptic="medium"
                                    onClick={() => retryCompletion({ wordId: word.id, data: { prompt: null } })}
                                    // relative を上書きして、行の右端に重ねる
                                    className="absolute right-3 top-1/2 -translate-y-1/2 active:-translate-y-1/2"
                                >
                                    再試行
                                </Button>
                            )}
                        </li>
                    )
                })}
            </ul>
        )
    }

    return (
        <PageContainer>
            <PageHeader title="一覧" desktopOnly />
            <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
                <TextField
                    type="search"
                    label="言葉や意味で絞り込む"
                    hideLabel
                    placeholder="言葉や意味で絞り込む"
                    leading={<LuSearch />}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="lg:flex-1"
                />
                <SegmentedControl
                    label="習得の状態"
                    options={[
                        { value: 'all', label: 'すべて' },
                        { value: 'mastered', label: '覚えた' },
                        { value: 'unmastered', label: '未習得' },
                    ]}
                    value={filterType}
                    onChange={setFilterType}
                    className="self-start lg:self-auto"
                />
            </div>
            {renderWords()}
        </PageContainer>
    )
}
