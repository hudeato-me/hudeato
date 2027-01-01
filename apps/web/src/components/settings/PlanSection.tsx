import { PLAN_LIMITS, type BillingMe } from '@hudeato/schema'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { LuCheck, LuExternalLink } from 'react-icons/lu'
import { BrushStroke } from '~/components/motion/BrushStroke'
import { Button } from '~/components/ui/Button'
import { ErrorState } from '~/components/ui/ErrorState'
import { InkWaiting } from '~/components/ui/InkWaiting'
import { Progress } from '~/components/ui/Progress'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { useToast } from '~/components/ui/toast'
import { billingKeys, openBilling, useBillingMe, useBillingPlans } from '~/hooks/use-billing'
import { formatDate, formatPrice } from '~/lib/billing-format'
import { haptic } from '~/lib/haptic'

// 決済から戻ったあと、反映を待つ間隔と長さ
const POLL_MS = 1500
const POLL_LIMIT_MS = 30_000

type Return = 'none' | 'waiting' | 'arrived' | 'late'

/**
 * 決済から戻ったときは、契約が反映されるまで読み直す。
 * 反映を確かめたら onSettled で URL の印を外す。
 */
function useCheckoutReturn(isReturning: boolean, onSettled: () => void) {
    const [state, setState] = useState<Return>(isReturning ? 'waiting' : 'none')
    const billing = useBillingMe(state === 'waiting' ? POLL_MS : false)
    const plan = billing.data?.plan

    useEffect(() => {
        if (state !== 'waiting' && state !== 'late') return
        if (plan === 'pro') {
            haptic('success')
            setState('arrived')
            onSettled()
        }
    }, [state, plan, onSettled])

    useEffect(() => {
        if (state !== 'waiting') return
        const timer = setTimeout(() => setState('late'), POLL_LIMIT_MS)
        return () => clearTimeout(timer)
    }, [state])

    return { state, billing, retry: () => setState('waiting') }
}

export function PlanSection({
    isReturning,
    onSettled,
}: {
    isReturning: boolean
    onSettled: () => void
}) {
    const { state, billing, retry } = useCheckoutReturn(isReturning, onSettled)
    const data = billing.data

    if (!data) {
        return billing.isError ? (
            <ErrorState
                title="プランを読み込めませんでした"
                onRetry={() => void billing.refetch()}
                isRetrying={billing.isFetching}
            />
        ) : (
            <SkeletonRegion className="space-y-4">
                <Skeleton className="h-32 rounded-card" />
                <Skeleton className="h-40 rounded-card" />
            </SkeletonRegion>
        )
    }

    return (
        <>
            {state !== 'none' && <ReturnNotice state={state} onRetry={retry} />}
            <CurrentPlan billing={data} />
            <Usage billing={data} />
            {data.plan === 'free' && state !== 'waiting' && <Upgrade />}
        </>
    )
}

function ReturnNotice({ state, onRetry }: { state: Return; onRetry: () => void }) {
    return (
        <div role="status" className="mb-6 rounded-card border border-line bg-paper-raised px-5 py-4">
            {state === 'arrived' ? (
                <>
                    <p className="text-[17px] font-medium">Pro になりました</p>
                    <BrushStroke variant="underline" drawOnMount className="mt-1 h-2.5 w-36 text-accent" />
                    <p className="mt-2 text-phrase text-sm text-ink-soft">
                        言葉もセットも、いくつでも集められます。
                    </p>
                </>
            ) : state === 'waiting' ? (
                <>
                    <p className="text-[15px] font-medium">お支払いを確認しています</p>
                    <InkWaiting className="mt-3 w-full" />
                    <p className="mt-3 text-[13px] text-ink-muted">数秒で反映されます。</p>
                </>
            ) : (
                <>
                    <p className="text-[15px] font-medium">反映に時間がかかっています</p>
                    <p className="mt-1.5 text-phrase text-[13px] leading-relaxed text-ink-muted">
                        お支払いが済んでいれば、少し待つと反映されます。二重に手続きする必要はありません。
                    </p>
                    <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
                        もう一度確かめる
                    </Button>
                </>
            )}
        </div>
    )
}

/** 決済か契約管理の画面を開くボタン */
function BillingButton({
    target,
    variant,
    block,
    children,
}: {
    target: 'checkout' | 'portal'
    variant?: 'primary' | 'secondary'
    block?: boolean
    children: string
}) {
    const toast = useToast()
    const queryClient = useQueryClient()
    const [isOpening, setOpening] = useState(false)

    // 決済の画面から「戻る」で帰ってきたとき、押せないままにしない
    useEffect(() => {
        const restore = () => {
            setOpening(false)
            void queryClient.invalidateQueries({ queryKey: billingKeys.me })
        }
        window.addEventListener('pageshow', restore)
        return () => window.removeEventListener('pageshow', restore)
    }, [queryClient])

    const open = async () => {
        setOpening(true)
        try {
            await openBilling(target)
        } catch {
            haptic('error')
            setOpening(false)
            toast.show({
                tone: 'danger',
                message:
                    target === 'checkout'
                        ? '決済の画面を開けませんでした。少し待って、もう一度お試しください'
                        : '契約の管理画面を開けませんでした。少し待って、もう一度お試しください',
            })
        }
    }

    return (
        <Button
            variant={variant}
            block={block}
            size={block ? 'lg' : 'md'}
            loading={isOpening}
            loadingLabel="開いています"
            onClick={() => void open()}
        >
            {children}
        </Button>
    )
}

function planNote({ plan, status, currentPeriodEnd, cancelAtPeriodEnd }: BillingMe) {
    if (status === 'past_due') return 'お支払いを確認できませんでした。支払い方法を確かめてください。'
    if (plan === 'free') return '無料でお使いいただいています。'
    if (!currentPeriodEnd) return null
    return cancelAtPeriodEnd
        ? `解約ずみです。${formatDate(currentPeriodEnd)}まで Pro をお使いいただけます。`
        : `次の更新日は${formatDate(currentPeriodEnd)}です。`
}

function CurrentPlan({ billing }: { billing: BillingMe }) {
    const note = planNote(billing)
    return (
        <div className="rounded-card border border-line bg-paper-raised px-5 py-4">
            <p className="text-[13px] text-ink-muted">いまのプラン</p>
            <p className="mt-0.5 text-2xl font-medium">{billing.plan === 'pro' ? 'Pro' : 'Free'}</p>
            {note && (
                <p
                    className={`mt-2 text-phrase text-[13px] leading-relaxed ${billing.status === 'past_due' ? 'text-danger' : 'text-ink-soft'}`}
                >
                    {note}
                </p>
            )}
            {(billing.plan === 'pro' || billing.status === 'past_due') && (
                <div className="mt-4">
                    <BillingButton target="portal" variant="secondary">
                        契約を管理する
                    </BillingButton>
                    <p className="mt-2 flex items-start gap-1.5 text-phrase text-xs leading-relaxed text-ink-muted">
                        <LuExternalLink aria-hidden className="mt-1 shrink-0" />
                        支払い方法の変更や解約は、決済サービスの画面で行います
                    </p>
                </div>
            )}
        </div>
    )
}

function Usage({ billing }: { billing: BillingMe }) {
    const { usage, limits } = billing
    const rows = [
        { label: 'セット', used: usage.sets, limit: limits.sets, unit: '個' },
        { label: '言葉', used: usage.words, limit: limits.words, unit: '件' },
        {
            label: '今月の AI 補完',
            used: usage.aiCompletionsThisMonth,
            limit: limits.aiCompletionsPerMonth,
            unit: '回',
        },
    ]
    return (
        <section aria-labelledby="usage-heading" className="mt-7">
            <h3 id="usage-heading" className="px-1 text-[13px] font-medium text-ink-muted">
                利用状況
            </h3>
            <dl className="mt-2 space-y-5 rounded-card border border-line bg-paper-raised px-5 py-5">
                {rows.map(({ label, used, limit, unit }) => {
                    const isFull = limit !== null && used >= limit
                    const text =
                        limit === null
                            ? `${used.toLocaleString()} ${unit}（上限なし）`
                            : `${used.toLocaleString()} / ${limit.toLocaleString()} ${unit}`
                    return (
                        <div key={label}>
                            <div className="flex items-baseline justify-between gap-3">
                                <dt className="text-sm">{label}</dt>
                                <dd className={`text-sm tabular-nums ${isFull ? 'text-danger' : 'text-ink-muted'}`}>
                                    {text}
                                </dd>
                            </div>
                            {limit !== null && (
                                <Progress
                                    className="mt-2"
                                    label={label}
                                    value={used}
                                    max={limit}
                                    valueText={text}
                                    tone={isFull ? 'danger' : 'ink'}
                                />
                            )}
                        </div>
                    )
                })}
            </dl>
        </section>
    )
}

const PRO_BENEFITS = [
    'セットと言葉は、いくつでも',
    `AI 補完は毎月 ${PLAN_LIMITS.pro.aiCompletionsPerMonth?.toLocaleString()} 回まで`,
]

function Upgrade() {
    const plans = useBillingPlans(true)
    const price = plans.data?.pro

    return (
        <section aria-labelledby="pro-heading" className="mt-7">
            <h3 id="pro-heading" className="px-1 text-[13px] font-medium text-ink-muted">
                Pro プラン
            </h3>
            <div className="mt-2 rounded-card border border-line-strong bg-paper-raised px-5 py-5 shadow-paper">
                {/* 価格が届く前後で高さを変えない */}
                <div className="flex h-9 items-center">
                    {price ? (
                        <p className="text-2xl font-medium tabular-nums">{formatPrice(price)}</p>
                    ) : plans.isPending ? (
                        <Skeleton className="h-7 w-32" />
                    ) : (
                        <p className="text-[13px] text-ink-muted">価格を読み込めませんでした</p>
                    )}
                </div>
                <ul className="mt-3 space-y-2">
                    {PRO_BENEFITS.map((benefit) => (
                        <li key={benefit} className="flex items-start gap-2 text-sm">
                            <LuCheck aria-hidden className="mt-1 shrink-0 text-accent" />
                            {benefit}
                        </li>
                    ))}
                </ul>
                <div className="mt-5">
                    {price ? (
                        <BillingButton target="checkout" block>
                            Pro にする
                        </BillingButton>
                    ) : (
                        <Button
                            variant="secondary"
                            block
                            size="lg"
                            loading={plans.isFetching}
                            onClick={() => void plans.refetch()}
                        >
                            もう一度読み込む
                        </Button>
                    )}
                </div>
                <p className="mt-3 text-center text-xs text-ink-muted">いつでも解約できます</p>
            </div>
        </section>
    )
}
