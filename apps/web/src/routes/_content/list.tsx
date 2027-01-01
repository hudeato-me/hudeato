import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { LuBookOpen, LuCloudOff, LuLayers, LuPlus, LuSearch, LuSearchX } from 'react-icons/lu'
import { BulkBar } from '~/components/list/BulkBar'
import { WordList, type WordListHandle } from '~/components/list/WordList'
import { ROW_HEIGHT, type RowActions } from '~/components/list/WordRow'
import { useCapture } from '~/components/shell/capture-context'
import { PageContainer, PageHeader } from '~/components/shell/Page'
import { Button } from '~/components/ui/Button'
import { EmptyState } from '~/components/ui/EmptyState'
import { ErrorState } from '~/components/ui/ErrorState'
import { Kbd } from '~/components/ui/Kbd'
import { LoadMore } from '~/components/ui/LoadMore'
import { SegmentedControl } from '~/components/ui/SegmentedControl'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { TextField } from '~/components/ui/TextField'
import { WordPanel } from '~/components/word/WordPanel'
import { useInlineWordPanel } from '~/components/word/WordPanelHost'
import { useBulkWords } from '~/hooks/use-bulk-words'
import { useCompletionStream } from '~/hooks/use-completion-stream'
import { useDebouncedValue } from '~/hooks/use-debounced-value'
import { useHotkeys } from '~/hooks/use-hotkeys'
import { useMastered } from '~/hooks/use-mastered'
import { useLinkedWord } from '~/hooks/use-linked-word'
import { useDeleteWordWithUndo, useWords } from '~/hooks/use-words'
import { useContentContext } from '~/lib/content-context'
import { haptic } from '~/lib/haptic'
import { useHiddenWords } from '~/lib/words/hidden'
import type { Word } from '~/types'

export const Route = createFileRoute('/_content/list')({
    ssr: false,
    component: WordsPage,
})

type FilterType = 'all' | 'mastered' | 'unmastered'

/** 詳細が描かれるのを待って、意味を書ける状態にする */
function startEditingMeaning(wordId: string, framesLeft = 60) {
    requestAnimationFrame(() => {
        const button = document.querySelector<HTMLButtonElement>(
            `[data-word-id="${CSS.escape(wordId)}"] [aria-label="意味を直す"]`,
        )
        if (button) button.click()
        else if (framesLeft > 0) startEditingMeaning(wordId, framesLeft - 1)
    })
}

const FILTERS = [
    { value: 'all', label: 'すべて' },
    { value: 'mastered', label: '覚えた' },
    { value: 'unmastered', label: '未習得' },
] as const

// J/K を押し続けている間は詳細を取りに行かない
const PANEL_FOLLOW_DELAY_MS = 120

function WordsPage() {
    const { selectedWordSetId, wordSets, isWordSetsLoading, openCreateSet } = useContentContext()
    const setId = selectedWordSetId ?? ''
    const selectedSet = wordSets.find((set) => set.id === selectedWordSetId)
    const { openCapture } = useCapture()
    const { inline: isDesktop, wordId, wordSetId, openWord, closeWord } = useInlineWordPanel()

    const [searchQuery, setSearchQuery] = useState('')
    const [filter, setFilter] = useState<FilterType>('all')
    // 絞り込みと検索はサーバーで行い、必要な分だけ読む
    const query = useDebouncedValue(searchQuery.trim())

    const {
        words,
        isError,
        isFetching,
        isPaused,
        isPlaceholderData,
        refetch,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        isFetchNextPageError,
    } = useWords(setId, { filter, q: query })
    const isFiltered = !!query || filter !== 'all'

    const [activeId, setActiveId] = useState<string | null>(wordId)
    const [selecting, setSelecting] = useState(false)
    const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
    const anchorRef = useRef<string | null>(null)
    const listRef = useRef<WordListHandle>(null)
    const toolbarRef = useRef<HTMLDivElement>(null)
    const searchRef = useRef<HTMLInputElement>(null)
    const followTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined)

    const mastered = useMastered(setId)
    const bulk = useBulkWords(setId)
    const deleteWord = useDeleteWordWithUndo(setId)
    const { complete } = useCompletionStream()

    const openId = wordId
    const panelSetId = wordSetId

    const exitSelection = useCallback(() => {
        setSelecting(false)
        setSelected(new Set())
        anchorRef.current = null
    }, [])

    // 別の条件やセットに移ったら、見えない行を選んだままにしない
    useEffect(() => exitSelection(), [setId, filter, query, exitSelection])

    // 別の場所（検索やリンク）から開いた言葉を、現在地にする
    useEffect(() => {
        if (wordId) setActiveId(wordId)
    }, [wordId])

    useEffect(() => () => clearTimeout(followTimerRef.current), [])

    useLinkedWord({ wordId, wordSetId, closeWord })

    const topInset = useCallback(() => (toolbarRef.current?.getBoundingClientRect().bottom ?? 0) + 4, [])

    // 詳細を開いている言葉を消したら、次の言葉へ移る。消える前の並びを覚えておく
    const orderRef = useRef<Word[]>([])
    const hidden = useHiddenWords()
    if (words?.some((word) => word.id === openId)) orderRef.current = words

    const neighborOf = (targetId: string) => {
        const order = orderRef.current.length > 0 ? orderRef.current : (words ?? [])
        const index = order.findIndex((word) => word.id === targetId)
        if (index < 0) return undefined
        const alive = (word: Word) => word.id !== targetId && !hidden.has(word.id)
        return order.slice(index + 1).find(alive) ?? order.slice(0, index).reverse().find(alive)
    }

    const handleDeletedInPane = () => {
        const next = openId ? neighborOf(openId) : undefined
        if (next) {
            setActiveId(next.id)
            openWord(next.id)
            listRef.current?.reveal(next.id)
        } else {
            closeWord()
        }
    }

    const toggleSelect = (word: Word, range: boolean) => {
        haptic('light')
        setSelecting(true)
        setActiveId(word.id)
        setSelected((previous) => {
            const next = new Set(previous)
            const order = words ?? []
            const from = order.findIndex((item) => item.id === anchorRef.current)
            const to = order.findIndex((item) => item.id === word.id)
            if (range && from >= 0 && to >= 0) {
                for (const item of order.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(item.id)
            } else if (next.has(word.id)) {
                next.delete(word.id)
            } else {
                next.add(word.id)
            }
            return next
        })
        anchorRef.current = word.id
    }

    const removeWord = (word: Word) => {
        const order = words ?? []
        const index = order.findIndex((item) => item.id === word.id)
        const next = order[index + 1] ?? order[index - 1]
        if (!deleteWord(word)) return
        // 詳細に出している言葉なら、パネルの側から次へ移る
        if (next && word.id === activeId) {
            setActiveId(next.id)
            if (isDesktop) requestAnimationFrame(() => listRef.current?.reveal(next.id))
        }
    }

    const actions: Omit<RowActions, 'register'> = {
        open: (word) => {
            haptic('light')
            clearTimeout(followTimerRef.current)
            setActiveId(word.id)
            openWord(word.id)
        },
        toggleSelect,
        toggleMastered: (word) => void mastered.toggle(word, !word.isMastered),
        remove: removeWord,
        retry: (word) => complete({ setId, wordId: word.id, text: word.text }),
        focus: (word) => setActiveId(word.id),
    }

    const activeWord = words?.find((word) => word.id === activeId)
    const selectedWords = words?.filter((word) => selected.has(word.id)) ?? []

    const move = (step: number) => {
        if (!words || words.length === 0) return
        const index = words.findIndex((word) => word.id === activeId)
        const next = words[index < 0 ? 0 : Math.min(Math.max(index + step, 0), words.length - 1)]
        setActiveId(next.id)
        listRef.current?.reveal(next.id)
        if (index >= words.length - 10 && hasNextPage && !isFetchingNextPage) void fetchNextPage()
        // 詳細を開いている間は、詳細も付いていく
        clearTimeout(followTimerRef.current)
        if (isDesktop && openId && !selecting) {
            followTimerRef.current = setTimeout(() => openWord(next.id), PANEL_FOLLOW_DELAY_MS)
        }
    }

    const markSelected = () => {
        void bulk.markAll(selectedWords)
        exitSelection()
    }
    const deleteSelected = () => {
        bulk.deleteAll(selectedWords)
        exitSelection()
    }

    useHotkeys(
        { j: () => move(1), k: () => move(-1), arrowdown: () => move(1), arrowup: () => move(-1) },
        { allowRepeat: true },
    )
    useHotkeys({
        '/': () => searchRef.current?.focus(),
        enter: () => activeWord && actions.open(activeWord),
        escape: () => {
            if (selecting) return exitSelection()
            if (openId) {
                closeWord()
                if (activeId) listRef.current?.reveal(activeId)
                return
            }
            setSearchQuery('')
        },
        x: () => activeWord && toggleSelect(activeWord, false),
        m: () => {
            if (selecting) markSelected()
            else if (activeWord) actions.toggleMastered(activeWord)
        },
        e: () => {
            if (!activeWord) return
            actions.open(activeWord)
            startEditingMeaning(activeWord.id)
        },
        delete: () => (selecting ? deleteSelected() : activeWord && removeWord(activeWord)),
        backspace: () => (selecting ? deleteSelected() : activeWord && removeWord(activeWord)),
    })

    const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return
        if (event.key === 'Escape') {
            event.preventDefault()
            if (searchQuery) setSearchQuery('')
            else event.currentTarget.blur()
        } else if (event.key === 'ArrowDown' && words?.[0]) {
            event.preventDefault()
            setActiveId(words[0].id)
            listRef.current?.reveal(words[0].id)
        } else if (event.key === 'Enter') {
            event.preventDefault()
            // スマホはキーボードを下げて結果を見せる
            if (!isDesktop) event.currentTarget.blur()
            else if (words?.[0]) actions.open(words[0])
        }
    }

    const noSet = !isWordSetsLoading && wordSets.length === 0

    const renderWords = () => {
        if (noSet) {
            return (
                <EmptyState
                    icon={<LuLayers />}
                    title="まだセットがありません"
                    description="セットを作ると、言葉を集めて一覧できるようになります。"
                    action={<Button onClick={openCreateSet}>セットを作る</Button>}
                />
            )
        }
        // 条件を変えた先が読めないときに、前の条件の結果を見せ続けない
        if (isPaused && (!words || isPlaceholderData)) {
            return (
                <ErrorState
                    icon={<LuCloudOff />}
                    title="オフラインです"
                    description="通信が戻ると、自動で読み込みます。"
                    onRetry={() => void refetch()}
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
                <SkeletonRegion className="overflow-hidden rounded-card border border-line bg-paper-raised">
                    {Array.from({ length: 9 }, (_, index) => (
                        <div
                            key={index}
                            className="flex flex-col justify-center gap-2 border-b border-line px-5 lg:flex-row lg:items-center lg:justify-start lg:gap-8 lg:px-11"
                            style={{ height: isDesktop ? ROW_HEIGHT.desktop : ROW_HEIGHT.mobile }}
                        >
                            <Skeleton className="h-5 w-28" />
                            <Skeleton className="h-3.5 w-52" />
                        </div>
                    ))}
                </SkeletonRegion>
            )
        }
        if (words.length === 0 && !isFiltered && !isPlaceholderData) {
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
        if (words.length === 0) {
            return (
                <EmptyState
                    icon={<LuSearchX />}
                    title={
                        query
                            ? `「${query}」に合う言葉はありません`
                            : filter === 'mastered'
                              ? '覚えた言葉はまだありません'
                              : '未習得の言葉はありません'
                    }
                    action={
                        query ? (
                            <Button icon={<LuPlus aria-hidden />} onClick={() => openCapture({ text: query })}>
                                <span className="max-w-[14rem] truncate">「{query}」を集める</span>
                            </Button>
                        ) : undefined
                    }
                    secondaryAction={
                        <Button
                            variant="ghost"
                            onClick={() => {
                                setSearchQuery('')
                                setFilter('all')
                            }}
                        >
                            条件を消す
                        </Button>
                    }
                />
            )
        }

        return (
            <>
                {/* 条件が変わったら作り直し、行が一斉に動かないようにする */}
                <div
                    key={`${setId}:${filter}:${isPlaceholderData ? '' : query}`}
                    className="overflow-hidden rounded-card border border-line bg-paper-raised shadow-paper"
                >
                    <WordList
                        ref={listRef}
                        words={words}
                        isDesktop={isDesktop}
                        activeId={activeId}
                        openId={isDesktop ? openId : null}
                        selecting={selecting}
                        selected={selected}
                        actions={actions}
                        topInset={topInset}
                    />
                </div>
                <LoadMore
                    hasMore={hasNextPage}
                    isLoading={isFetchingNextPage}
                    isError={isFetchNextPageError}
                    onLoadMore={() => void fetchNextPage()}
                />
            </>
        )
    }

    const count = selectedSet?.wordCount

    return (
        <PageContainer width="wide">
            <div className="lg:grid lg:grid-cols-[minmax(22rem,1fr)_minmax(0,1.1fr)] lg:items-start lg:gap-8">
                <section aria-label="言葉の一覧" className="min-w-0">
                    <PageHeader
                        title="一覧"
                        description={
                            selectedSet ? (
                                <span className="tabular-nums">
                                    {selectedSet.name}
                                    {count !== undefined && ` ・ ${count.toLocaleString()}語`}
                                </span>
                            ) : undefined
                        }
                        desktopOnly
                        className="lg:mb-4"
                    />
                    {!noSet && (
                        <div
                            ref={toolbarRef}
                            className="sticky top-0 z-20 -mx-1 space-y-2 bg-paper px-1 pb-2 pt-[max(env(safe-area-inset-top),0.25rem)] lg:pt-2"
                        >
                            <TextField
                                ref={searchRef}
                                type="search"
                                label="言葉や意味で絞り込む"
                                hideLabel
                                placeholder="言葉や意味で絞り込む"
                                leading={<LuSearch />}
                                trailing={searchQuery ? undefined : <Kbd combo="/" className="mr-2" />}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onKeyDown={handleSearchKeyDown}
                                enterKeyHint="search"
                                aria-keyshortcuts="/"
                            />
                            <div className="flex items-center justify-between gap-2">
                                <SegmentedControl
                                    label="習得の状態"
                                    size="sm"
                                    options={FILTERS}
                                    value={filter}
                                    onChange={setFilter}
                                />
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={!words?.length}
                                    onClick={() => (selecting ? exitSelection() : setSelecting(true))}
                                >
                                    {selecting ? '完了' : '選択'}
                                </Button>
                            </div>
                        </div>
                    )}
                    {renderWords()}
                    {/* 下の帯に最後の行が隠れないようにする */}
                    {selecting && <div aria-hidden="true" className="h-16 lg:hidden" />}
                    <BulkBar
                        open={selecting}
                        count={selectedWords.length}
                        loadedCount={words?.length ?? 0}
                        progress={bulk.progress}
                        onSelectAll={() => setSelected(new Set(words?.map((word) => word.id)))}
                        onMaster={markSelected}
                        onDelete={deleteSelected}
                        onCancel={bulk.cancel}
                        onClose={exitSelection}
                    />
                </section>

                {isDesktop && !noSet && (
                    <aside
                        aria-label="言葉の詳細"
                        // 矢印キーは詳細の中のスクロールに使う（一覧の移動にしない）
                        onKeyDown={(event) => {
                            if (event.key.startsWith('Arrow')) event.stopPropagation()
                        }}
                        className="sticky top-8 max-h-[calc(100dvh-4rem)] min-h-[24rem] overflow-y-auto overscroll-contain rounded-card border border-line bg-paper-raised p-8 shadow-paper"
                    >
                        {openId && panelSetId ? (
                            <WordPanel
                                key={openId}
                                variant="pane"
                                wordSetId={panelSetId}
                                wordId={openId}
                                onClose={closeWord}
                                onDeleted={handleDeletedInPane}
                            />
                        ) : (
                            <PanePlaceholder />
                        )}
                    </aside>
                )}
            </div>
            <span className="sr-only" role="status">
                {query && words && !isPlaceholderData
                    ? `${words.length}${hasNextPage ? '件以上' : '件'}見つかりました`
                    : ''}
            </span>
        </PageContainer>
    )
}

function PanePlaceholder() {
    return (
        <div className="flex min-h-[20rem] flex-col items-center justify-center gap-6 text-center">
            <p className="text-sm text-ink-muted">言葉を選ぶと、ここに詳しく出ます</p>
            <dl className="grid grid-cols-[auto_auto] items-center gap-x-4 gap-y-2.5 text-[13px] text-ink-muted">
                {SHORTCUTS.map(([keys, label]) => (
                    <div key={label} className="contents">
                        <dt className="flex justify-end gap-1">
                            {keys.map((key) => (
                                <Kbd key={key} combo={key === 'delete' ? undefined : key}>
                                    {key === 'delete' ? 'Del' : undefined}
                                </Kbd>
                            ))}
                        </dt>
                        <dd className="text-left">{label}</dd>
                    </div>
                ))}
            </dl>
        </div>
    )
}

const SHORTCUTS: Array<[string[], string]> = [
    [['j', 'k'], '移動'],
    [['enter'], '開く'],
    [['m'], '覚えた'],
    [['x'], '選ぶ'],
    [['e'], '編集'],
    [['delete'], '削除'],
    [['/'], '絞り込む'],
]
