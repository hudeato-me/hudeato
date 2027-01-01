import { createFileRoute, Outlet, redirect, useRouterState } from '@tanstack/react-router'
import { AnimatePresence, MotionConfig } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import { PasskeyOffer } from '~/components/auth/PasskeyOffer'
import { QueryProvider } from '~/components/QueryProvider'
import { LimitDialogProvider } from '~/components/billing/limit-dialog'
import { ConnectionErrorScreen } from '~/components/ConnectionErrorScreen'
import { DefaultCatchBoundary } from '~/components/DefaultCatchBoundary'
import { AppSkeleton } from '~/components/shell/AppSkeleton'
import { SelectionCollect } from '~/components/capture/SelectionCollect'
import { CaptureProvider, useCapture } from '~/components/shell/capture-context'
import { CommandPalette } from '~/components/shell/CommandPalette'
import { Footer } from '~/components/shell/Footer'
import { Header } from '~/components/shell/Header'
import { Sidebar } from '~/components/shell/Sidebar'
import { WordSetDialogs, type WordSetDialog } from '~/components/shell/WordSetDialogs'
import { WordSetList, type WordSetListProps } from '~/components/shell/WordSetList'
import { preloadToasts } from '~/components/ui/toast'
import { Button } from '~/components/ui/Button'
import { ErrorState } from '~/components/ui/ErrorState'
import { FlightLayer } from '~/components/motion/flight'
import { WordPanelHost } from '~/components/word/WordPanelHost'
import { Sheet } from '~/components/ui/Sheet'
import { useHotkeys } from '~/hooks/use-hotkeys'
import { useIsDesktop } from '~/hooks/use-media-query'
import { usePendingCompletion } from '~/hooks/use-pending-completion'
import { parseWordSearch } from '~/hooks/use-word-detail'
import { useOwnedCache } from '~/hooks/use-owned-cache'
import { useSelectedWordSet } from '~/hooks/use-selected-word-set'
import { useStudySync } from '~/hooks/use-study'
import { useWordSets } from '~/hooks/use-words'
import { cn } from '~/lib/cn'
import { ContentContext } from '~/lib/content-context'
import { loginSearchFor } from '~/lib/login-redirect'
import { getSession, SessionUnavailableError } from '~/lib/session'

export const Route = createFileRoute('/_content')({
    ssr: false,
    validateSearch: parseWordSearch,
    beforeLoad: async ({ location }) => {
        // 未ログインのときだけログインページへ移す。確認に失敗したときは errorComponent に任せる
        // ログイン中と分かっていれば通信を待たない（画面の移動を遅らせない）
        const session = await getSession()
        if (!session) {
            throw redirect({ to: '/login', search: loginSearchFor(location.href) })
        }
        // 初回の案内がまだの人は、先に案内へ。外から言葉を持ち込む入口は止めない
        if (
            session.user.onboardingCompletedAt === null &&
            !['/onboarding', '/capture'].includes(location.pathname)
        ) {
            throw redirect({ to: '/onboarding', replace: true })
        }
        return { session }
    },
    errorComponent: (props) =>
        props.error instanceof SessionUnavailableError ? (
            <ConnectionErrorScreen />
        ) : (
            <DefaultCatchBoundary {...props} />
        ),
    pendingComponent: AppSkeleton,
    component: () => (
        <QueryProvider>
            <OwnedContentLayout />
        </QueryProvider>
    ),
})

function OwnedContentLayout() {
    const { session } = Route.useRouteContext()
    const isOwned = useOwnedCache(session.user.id)
    // このあと通知（保存の失敗・取り消し）がすぐ出せるように、先に読んでおく
    useEffect(() => {
        preloadToasts()
    }, [])
    // OS の「動きを減らす」設定では、位置や大きさの動きを止める。
    // 動きの部品を使うのは中の画面だけなので、ここに置いて公開ページの読み込みを軽くする
    return (
        <MotionConfig reducedMotion="user">
            {isOwned ? <ContentLayout /> : <AppSkeleton />}
        </MotionConfig>
    )
}

function ContentLayout() {
    const { session } = Route.useRouteContext()
    const isDesktop = useIsDesktop()
    useStudySync(session.user.id)
    const wordSetsQuery = useWordSets(true)
    const wordSets = wordSetsQuery.data ?? []
    const [selectedWordSetId, selectWordSet] = useSelectedWordSet(wordSets)
    const selectedWordSet = wordSets.find((set) => set.id === selectedWordSetId)
    const isSetsUnavailable = wordSetsQuery.isError && !wordSetsQuery.data
    usePendingCompletion(selectedWordSetId)
    // 没入モード（クイズ出題中）。ONの間はサイドバー・ヘッダー・下部ナビを退場させる。
    const [immersiveRequested, setImmersive] = useState(false)
    // 初回の案内は、画面を開いた最初の描画から紙だけにする
    const isOnboarding = useRouterState({
        select: (state) => state.matches.some((match) => match.routeId === '/_content/onboarding'),
    })
    const immersive = immersiveRequested || isOnboarding
    const [setsDialog, setSetsDialog] = useState<WordSetDialog | null>(null)
    const [isSetSheetOpen, setSetSheetOpen] = useState(false)
    const [isSearchOpen, setSearchOpen] = useState(false)

    const openCreateSet = useCallback(() => setSetsDialog({ type: 'create' }), [])
    const openSearch = useCallback(() => setSearchOpen(true), [])

    const closeSheetThen = (dialog: WordSetDialog) => {
        setSetSheetOpen(false)
        setSetsDialog(dialog)
    }

    const setList: WordSetListProps = {
        sets: wordSets,
        selectedId: selectedWordSetId,
        isLoading: wordSetsQuery.isPending,
        isUnavailable: isSetsUnavailable,
        onSelect: selectWordSet,
        onOpenSettings: (setId) => closeSheetThen({ type: 'settings', setId }),
        onDelete: (setId) => setSetsDialog({ type: 'delete', setId }),
    }

    return (
        <ContentContext.Provider
            value={{
                selectedWordSetId,
                wordSets,
                isWordSetsLoading: wordSetsQuery.isPending,
                selectWordSet,
                openCreateSet,
                setImmersive,
            }}
        >
            <LimitDialogProvider>
            <CaptureProvider wordSetId={selectedWordSetId} onMissingSet={openCreateSet}>
                <ShellHotkeys enabled={!immersive} onOpenSearch={openSearch} />
                <PasskeyOffer userId={session.user.id} enabled={!immersive} />
                <a
                    href="#main"
                    className="sr-only rounded-full bg-ink px-4 py-2 text-sm text-paper focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50"
                >
                    本文へ移動
                </a>
                <div className="min-h-dvh lg:flex">
                    {isDesktop && !immersive && (
                        <Sidebar
                            account={session.user}
                            setList={setList}
                            onCreateSet={openCreateSet}
                            onOpenSearch={openSearch}
                        />
                    )}
                    <div className="min-w-0 flex-1">
                        <main
                            id="main"
                            tabIndex={-1}
                            // immersive時の上下余白は --immersive-pad-* と揃える（出題画面が高さの計算に使う）
                            className={cn(
                                'mx-auto w-full max-w-[430px] px-4 outline-none lg:max-w-none lg:px-10',
                                immersive
                                    ? 'pb-(--immersive-pad-bottom) pt-(--immersive-pad-top)'
                                    : 'pb-[calc(env(safe-area-inset-bottom)_+_6.5rem)] pt-[env(safe-area-inset-top)] lg:pb-16 lg:pt-8',
                            )}
                        >
                            {!isDesktop && !immersive && (
                                <div className="mb-3">
                                    <Header
                                        account={session.user}
                                        setName={
                                            selectedWordSet?.name ??
                                            (wordSetsQuery.isPending
                                                ? '…'
                                                : isSetsUnavailable
                                                  ? '未取得'
                                                  : 'セットを作る')
                                        }
                                        onOpenSets={() =>
                                            wordSets.length > 0 || isSetsUnavailable
                                                ? setSetSheetOpen(true)
                                                : openCreateSet()
                                        }
                                    />
                                </div>
                            )}
                            {isSetsUnavailable ? (
                                <ErrorState
                                    headingLevel="h1"
                                    title="セットを読み込めませんでした"
                                    onRetry={() => void wordSetsQuery.refetch()}
                                    isRetrying={wordSetsQuery.isFetching}
                                    className="pt-24"
                                />
                            ) : (
                                <Outlet />
                            )}
                        </main>
                    </div>
                </div>

                <AnimatePresence initial={false}>
                    {!isDesktop && !immersive && <Footer onOpenSearch={openSearch} />}
                </AnimatePresence>

                <Sheet
                    open={isSetSheetOpen && !isDesktop}
                    onClose={() => setSetSheetOpen(false)}
                    title="セット"
                    footer={
                        <Button
                            variant="secondary"
                            size="lg"
                            block
                            onClick={() => closeSheetThen({ type: 'create' })}
                        >
                            新しいセットを作る
                        </Button>
                    }
                >
                    <WordSetList
                        {...setList}
                        onSelect={(setId) => {
                            selectWordSet(setId)
                            setSetSheetOpen(false)
                        }}
                    />
                </Sheet>
                <CommandPalette open={isSearchOpen} onClose={() => setSearchOpen(false)} />
                <WordSetDialogs
                    dialog={setsDialog}
                    wordSets={wordSets}
                    onClose={() => setSetsDialog(null)}
                    onCreated={selectWordSet}
                />
                <WordPanelHost />
                <SelectionCollect />
                <FlightLayer />
            </CaptureProvider>
            </LimitDialogProvider>
        </ContentContext.Provider>
    )
}

// 「言葉を集める」は CaptureProvider の内側からしか呼べないため、別の部品にする
function ShellHotkeys({ enabled, onOpenSearch }: { enabled: boolean; onOpenSearch: () => void }) {
    const { openCapture } = useCapture()
    useHotkeys({ n: () => openCapture(), 'mod+k': onOpenSearch }, { enabled })
    return null
}
