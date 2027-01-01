import type { WordTextsResponse } from '@hudeato/schema'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useMotionValue } from 'motion/react'
import { useLayoutEffect, useRef, useState } from 'react'
import { LuBookOpen, LuChevronLeft, LuChevronRight, LuCloudOff, LuLayers, LuPlus } from 'react-icons/lu'
import { Book, type BookHandle, type PageSide } from '~/components/browse/Book'
import { BrowsePageContent } from '~/components/browse/BrowsePageContent'
import type { BrowseEntry, PageActions } from '~/components/browse/Pages'
import { useCapture } from '~/components/shell/capture-context'
import { PageContainer, PageHeader } from '~/components/shell/Page'
import { Button } from '~/components/ui/Button'
import { EmptyState } from '~/components/ui/EmptyState'
import { ErrorState } from '~/components/ui/ErrorState'
import { IconButton } from '~/components/ui/IconButton'
import { Kbd } from '~/components/ui/Kbd'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { useToast } from '~/components/ui/toast'
import { useBrowseCards } from '~/hooks/use-browse-cards'
import { useHotkeys } from '~/hooks/use-hotkeys'
import { useMastered } from '~/hooks/use-mastered'
import { useIsDesktop } from '~/hooks/use-media-query'
import { useTtsPlayer } from '~/hooks/use-tts'
import { useWordTexts, wordRenderKey } from '~/hooks/use-words'
import { useContentContext } from '~/lib/content-context'

export const Route = createFileRoute('/_content/browse')({
    ssr: false,
    component: BrowsePage,
})

type Item = WordTextsResponse['items'][number]

// 本の高さ。スマホは上の帯と下のナビを除いた残りいっぱいに使う
const BOOK_HEIGHT =
    'h-[calc(100dvh-14.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[26rem] lg:h-[clamp(27rem,calc(100dvh-15rem),40rem)]'

function BrowsePage() {
    const { selectedWordSetId, wordSets, isWordSetsLoading, openCreateSet } = useContentContext()
    const { openCapture } = useCapture()
    const setId = selectedWordSetId ?? ''
    const selectedSet = wordSets.find((set) => set.id === selectedWordSetId)
    const texts = useWordTexts(setId)

    const renderContent = () => {
        if (!isWordSetsLoading && wordSets.length === 0) {
            return (
                <EmptyState
                    icon={<LuLayers />}
                    title="まだセットがありません"
                    description="セットを作って言葉を集めると、本のようにめくって眺められます。"
                    action={<Button onClick={openCreateSet}>セットを作る</Button>}
                />
            )
        }
        if (!texts.data && texts.fetchStatus === 'paused') {
            return (
                <ErrorState
                    icon={<LuCloudOff />}
                    title="オフラインです"
                    description="通信が戻ると、自動で読み込みます。"
                    onRetry={() => void texts.refetch()}
                />
            )
        }
        if (texts.isError && !texts.data) {
            return (
                <ErrorState
                    title="言葉を読み込めませんでした"
                    onRetry={() => void texts.refetch()}
                    isRetrying={texts.isFetching}
                />
            )
        }
        if (!texts.data) {
            return (
                <SkeletonRegion>
                    <Skeleton className={`mx-auto w-full max-w-[64rem] rounded-card ${BOOK_HEIGHT}`} />
                    <Skeleton className="mx-auto mt-3 h-11 w-64 rounded-full" />
                </SkeletonRegion>
            )
        }
        if (texts.data.length === 0) {
            return (
                <EmptyState
                    icon={<LuBookOpen />}
                    title="まだ言葉がありません"
                    description="集めた言葉が、1ページずつ本になります。"
                    action={
                        <Button icon={<LuPlus aria-hidden />} onClick={() => openCapture()}>
                            言葉を集める
                        </Button>
                    }
                />
            )
        }
        return <BrowseBook key={setId} setId={setId} items={texts.data} />
    }

    return (
        <PageContainer width="wide" className="max-lg:pb-0">
            <PageHeader
                title="眺める"
                description={selectedSet?.name}
                desktopOnly
                className="lg:mb-4"
            />
            <h1 className="sr-only lg:hidden">眺める</h1>
            {renderContent()}
        </PageContainer>
    )
}

const storageKey = (setId: string) => `hudeato:browse:${setId}`

// 前に開いていた言葉。保存できない環境では、最初から始める
const readPlace = (setId: string) => {
    try {
        return window.sessionStorage.getItem(storageKey(setId))
    } catch {
        return null
    }
}

const savePlace = (setId: string, wordId: string) => {
    try {
        window.sessionStorage.setItem(storageKey(setId), wordId)
    } catch {
        // 続きから開けないだけなので、そのまま進める
    }
}

function BrowseBook({ setId, items }: { setId: string; items: Item[] }) {
    const isDesktop = useIsDesktop()
    const { openWord, openCapture } = useCapture()
    const toast = useToast()
    const tts = useTtsPlayer()
    const mastered = useMastered(setId)
    const bookRef = useRef<BookHandle>(null)

    const [index, setIndex] = useState(() => {
        const saved = readPlace(setId)
        return Math.max(0, items.findIndex((item) => item.id === saved))
    })
    const position = useMotionValue(index)
    const current = items[Math.min(index, items.length - 1)]

    // 言葉が増えたり減ったりしても、開いている言葉のページを保つ
    const currentKeyRef = useRef(wordRenderKey(current.id))
    const itemsRef = useRef(items)
    useLayoutEffect(() => {
        if (itemsRef.current === items) return
        itemsRef.current = items
        const next = items.findIndex((item) => wordRenderKey(item.id) === currentKeyRef.current)
        if (next >= 0 && next !== index) {
            position.jump(next)
            setIndex(next)
        }
    }, [items, index, position])

    const handleIndexChange = (next: number) => {
        const item = items[next]
        if (!item) return
        if (wordRenderKey(item.id) !== currentKeyRef.current) tts.stop()
        currentKeyRef.current = wordRenderKey(item.id)
        savePlace(setId, item.id)
        setIndex(next)
    }

    const cards = useBrowseCards(
        setId,
        items.map((item) => item.id),
        index,
    )

    const latestActions: PageActions = {
        speak: (text) => {
            if (!navigator.onLine) {
                toast.show({ id: 'tts', message: 'オフラインでは発音を聞けません' })
                return
            }
            void tts.play(text)
        },
        toggleMastered: (entry: BrowseEntry) => void mastered.toggle(entry, !entry.isMastered),
        openDetail: (entry: BrowseEntry) => openWord(entry.id),
        retry: cards.refetch,
    }
    // ページをめくるたびに全ページを描き直さないよう、渡す操作は作り直さない
    const actionsRef = useRef(latestActions)
    actionsRef.current = latestActions
    const [actions] = useState<PageActions>(() => ({
        speak: (text) => actionsRef.current.speak(text),
        toggleMastered: (entry) => actionsRef.current.toggleMastered(entry),
        openDetail: (entry) => actionsRef.current.openDetail(entry),
        retry: () => actionsRef.current.retry(),
    }))

    const renderPage = (page: number, side: PageSide) => {
        const item = items[page]
        if (!item) return null
        return (
            <BrowsePageContent
                key={wordRenderKey(item.id)}
                setId={setId}
                item={item}
                card={cards.cards.get(item.id)}
                isAnswered={cards.answered.has(item.id)}
                status={cards.isError || cards.isPaused ? 'error' : 'loading'}
                side={side}
                actions={actions}
            />
        )
    }

    const card = cards.cards.get(current.id)
    useHotkeys(
        {
            arrowleft: () => bookRef.current?.turn(-1, true),
            arrowright: () => bookRef.current?.turn(1, true),
        },
        { allowRepeat: true },
    )
    useHotkeys({
        home: () => bookRef.current?.goTo(0),
        end: () => bookRef.current?.goTo(items.length - 1),
        p: () => actions.speak(current.text),
        m: () => {
            if (card) void mastered.toggle(current, !current.isMastered)
        },
        enter: () => openWord(current.id),
    })

    const isLast = index >= items.length - 1

    return (
        <div className="mx-auto max-w-[64rem]">
            <div role="region" aria-roledescription="本" aria-label="集めた言葉の本" className={BOOK_HEIGHT}>
                <Book
                    ref={bookRef}
                    position={position}
                    count={items.length}
                    spread={isDesktop}
                    onIndexChange={handleIndexChange}
                    renderPage={renderPage}
                />
            </div>

            <div className="mt-2 flex items-center gap-2 lg:mt-4 lg:gap-4">
                <IconButton
                    label="前のページ"
                    icon={<LuChevronLeft />}
                    disabled={index === 0}
                    onClick={() => bookRef.current?.turn(-1)}
                />
                <input
                    type="range"
                    min={1}
                    max={items.length}
                    value={index + 1}
                    onChange={(event) => bookRef.current?.goTo(Number(event.target.value) - 1)}
                    aria-label="ページを選ぶ"
                    aria-valuetext={`${items.length}ページ中${index + 1}ページ、${current.text}`}
                    disabled={items.length < 2}
                    className="h-11 min-w-0 flex-1 cursor-pointer accent-ink"
                />
                <p className="min-w-[4.5rem] text-center text-[13px] text-ink-muted tabular-nums">
                    {index + 1} / {items.length.toLocaleString()}
                </p>
                <IconButton
                    label="次のページ"
                    icon={<LuChevronRight />}
                    disabled={isLast}
                    onClick={() => bookRef.current?.turn(1)}
                />
            </div>

            {/* 手がかりと、読み終えた先 */}
            <p className="mt-2 hidden items-center justify-center gap-4 text-xs text-ink-muted lg:flex">
                <span className="flex items-center gap-1.5">
                    <Kbd>←</Kbd>
                    <Kbd>→</Kbd>
                    めくる
                </span>
                <span className="flex items-center gap-1.5">
                    <Kbd combo="p" />
                    発音
                </span>
                <span className="flex items-center gap-1.5">
                    <Kbd combo="m" />
                    覚えた
                </span>
                <span className="flex items-center gap-1.5">
                    <Kbd combo="enter" />
                    詳しく
                </span>
                {items.length >= 1000 && (
                    <Link to="/list" className="text-accent underline-offset-4 hover:underline">
                        新しい1,000語まで。ほかは一覧で
                    </Link>
                )}
                {isLast && (
                    <button type="button" className="text-accent underline-offset-4 hover:underline" onClick={() => openCapture()}>
                        ここまで。次の言葉を集める
                    </button>
                )}
            </p>
            <p className="sr-only" role="status">
                {current.text}
            </p>
        </div>
    )
}
