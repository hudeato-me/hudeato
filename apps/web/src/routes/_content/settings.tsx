import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, type ComponentType } from 'react'
import {
    LuChevronLeft,
    LuChevronRight,
    LuCreditCard,
    LuKeyboard,
    LuPuzzle,
    LuScrollText,
    LuUser,
    LuVolume2,
} from 'react-icons/lu'
import { AccountSection } from '~/components/settings/AccountSection'
import { ExtensionSection } from '~/components/settings/ExtensionSection'
import { LEGAL_PAGES, LegalSection } from '~/components/settings/LegalSection'
import { PlanSection } from '~/components/settings/PlanSection'
import { PreferenceSection } from '~/components/settings/PreferenceSection'
import { ShortcutsSection } from '~/components/settings/ShortcutsSection'
import { PageContainer } from '~/components/shell/Page'
import { HapticOverlay } from '~/components/ui/haptic'
import { Skeleton } from '~/components/ui/Skeleton'
import { useToast } from '~/components/ui/toast'
import { useBillingMe } from '~/hooks/use-billing'
import { useIsDesktop } from '~/hooks/use-media-query'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'

const SECTIONS = ['account', 'plan', 'sound', 'extension', 'shortcuts', 'legal'] as const
type Section = (typeof SECTIONS)[number]

interface SettingsSearch {
    /** 省くと、デスクトップはアカウント、スマホは項目の一覧 */
    section?: Section
    /** 決済の画面から戻った */
    billing?: 'success'
    /** Google の連携に失敗して戻った */
    error?: string
}

const EXTENSION_STORE_URL = import.meta.env.VITE_EXTENSION_STORE_URL as string | undefined

const META: Record<Section, { label: string; icon: ComponentType<{ className?: string }> }> = {
    account: { label: 'アカウント', icon: LuUser },
    plan: { label: 'プランと利用状況', icon: LuCreditCard },
    sound: { label: '音と触覚', icon: LuVolume2 },
    extension: { label: 'ブラウザ拡張', icon: LuPuzzle },
    shortcuts: { label: 'キーボード操作', icon: LuKeyboard },
    legal: { label: '規約とプライバシー', icon: LuScrollText },
}

export const Route = createFileRoute('/_content/settings')({
    ssr: false,
    validateSearch: (search: Record<string, unknown>): SettingsSearch => ({
        ...(SECTIONS.includes(search.section as Section) ? { section: search.section as Section } : {}),
        ...(search.billing === 'success' ? { billing: 'success' as const } : {}),
        ...(typeof search.error === 'string' ? { error: search.error } : {}),
    }),
    head: () => ({ meta: [{ title: '設定 | hudeato' }] }),
    component: SettingsPage,
})

const linkErrorMessage = (error: string) =>
    error.includes('already')
        ? 'その Google アカウントは、ほかのアカウントと連携されています'
        : 'Google を連携できませんでした。同じメールアドレスの Google アカウントを選んでください'

function SettingsPage() {
    const router = useRouter()
    const toast = useToast()
    const { session } = Route.useRouteContext()
    const search = Route.useSearch()
    const navigate = Route.useNavigate()
    const isDesktop = useIsDesktop()
    const billing = useBillingMe()
    // 項目の一覧から開いたかどうか。戻るボタンで履歴を戻るか、置き換えるかを決める
    const cameFromIndexRef = useRef(false)
    const headingRef = useRef<HTMLHeadingElement>(null)

    const billingEnabled = billing.data?.billingEnabled
    const legalPages = LEGAL_PAGES.filter((page) => page.path in router.routesByPath)
    const isAvailable: Record<Section, boolean> = {
        account: true,
        // 課金を使わない環境では、プランの項目ごと出さない
        plan: billingEnabled === true,
        sound: true,
        extension: !!EXTENSION_STORE_URL,
        shortcuts: isDesktop,
        legal: legalPages.length > 0,
    }

    const requested = search.section ?? (search.billing ? 'plan' : undefined)
    // 出せない項目を指されたら、アカウントを見せる。課金の有無が分からないうちは、
    // プランの画面で読み込みと失敗を見せる
    const isUnknownPlan = requested === 'plan' && billing.data === undefined
    const opened = requested && (isAvailable[requested] || isUnknownPlan) ? requested : undefined
    const current: Section = opened ?? 'account'

    const previousRef = useRef(opened)
    useEffect(() => {
        // 画面の中で項目を開いたら、その見出しから読めるようにする
        if (!isDesktop && opened && previousRef.current !== opened) {
            headingRef.current?.focus()
            window.scrollTo(0, 0)
        }
        previousRef.current = opened
    }, [opened, isDesktop])

    useEffect(() => {
        if (!search.error) return
        toast.show({ id: 'link-error', tone: 'danger', duration: 8000, message: linkErrorMessage(search.error) })
        void navigate({ search: { section: 'account' }, replace: true })
    }, [search.error, toast, navigate])

    const clearBillingMark = useCallback(
        () => void navigate({ search: { section: 'plan' }, replace: true }),
        [navigate],
    )

    const back = () => {
        haptic('light')
        if (cameFromIndexRef.current) router.history.back()
        else void navigate({ search: {}, replace: true })
    }

    return (
        <PageContainer width="default">
            <h1 className={cn('mb-5 text-lg font-medium lg:mb-8 lg:text-2xl', opened && 'max-lg:hidden')}>
                設定
            </h1>
            <div className="lg:grid lg:grid-cols-[13rem_minmax(0,34rem)] lg:gap-10">
                <nav aria-label="設定の項目" className={cn(opened && 'max-lg:hidden')}>
                    <ul className="max-lg:divide-y max-lg:divide-line max-lg:rounded-card max-lg:border max-lg:border-line max-lg:bg-paper-raised lg:sticky lg:top-8 lg:space-y-1">
                        {SECTIONS.map((section) => {
                            const { label, icon: Icon } = META[section]
                            if (section === 'plan' && billing.isPending) {
                                return (
                                    <li key={section} aria-hidden className="flex h-14 items-center px-4 lg:h-11 lg:px-3">
                                        <Skeleton className="h-4 w-32" />
                                    </li>
                                )
                            }
                            if (!isAvailable[section]) return null
                            const isCurrent = current === section
                            return (
                                <li key={section}>
                                    <Link
                                        from={Route.fullPath}
                                        search={{ section }}
                                        replace={isDesktop}
                                        onClick={() => {
                                            haptic('light')
                                            cameFromIndexRef.current = !isDesktop
                                        }}
                                        aria-current={isDesktop && isCurrent ? 'page' : undefined}
                                        className={cn(
                                            'flex h-14 items-center gap-3 px-4 text-[15px] hover:bg-wash lg:h-11 lg:rounded-control lg:px-3 lg:text-sm',
                                            isCurrent && 'lg:bg-wash-strong lg:font-medium',
                                        )}
                                    >
                                        <Icon className="text-lg text-ink-muted" />
                                        <span className="flex-1">{label}</span>
                                        <LuChevronRight aria-hidden className="text-ink-muted lg:hidden" />
                                        <HapticOverlay />
                                    </Link>
                                </li>
                            )
                        })}
                    </ul>
                </nav>

                <div className={cn('min-w-0 pb-6', !opened && 'max-lg:hidden')}>
                    <button
                        type="button"
                        onClick={back}
                        className="-ml-2 mb-1 inline-flex h-11 items-center gap-1 rounded-full pl-1 pr-3 text-sm text-ink-muted lg:hidden"
                    >
                        <LuChevronLeft aria-hidden className="text-lg" />
                        設定
                    </button>
                    <h2
                        ref={headingRef}
                        tabIndex={-1}
                        className="mb-4 text-lg font-medium outline-none lg:sr-only"
                    >
                        {META[current].label}
                    </h2>
                    {current === 'account' && <AccountSection session={session} />}
                    {current === 'plan' && (
                        <PlanSection isReturning={search.billing === 'success'} onSettled={clearBillingMark} />
                    )}
                    {current === 'sound' && <PreferenceSection />}
                    {current === 'extension' && EXTENSION_STORE_URL && (
                        <ExtensionSection storeUrl={EXTENSION_STORE_URL} />
                    )}
                    {current === 'shortcuts' && <ShortcutsSection />}
                    {current === 'legal' && <LegalSection pages={legalPages} />}
                </div>
            </div>
        </PageContainer>
    )
}
