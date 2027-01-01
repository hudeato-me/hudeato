import type { BillingPlans, PlanLimits } from '@hudeato/schema'
import { useEffect, useState } from 'react'
import { apiBaseUrl } from '~/lib/api-base-url'

// LP は認証クライアントや API クライアントを読まず、要る2つだけを素の fetch で尋ねる

function useJson<T>(path: string, read: (body: unknown) => T | Promise<T>, initial: T): T {
  const [value, setValue] = useState(initial)
  useEffect(() => {
    const controller = new AbortController()
    fetch(`${apiBaseUrl}${path}`, { credentials: 'include', signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
      .then(read)
      .then((result) => setValue(() => result))
      // つながらないときは、ログインしていない人向けの表示のままにする
      .catch(() => {})
    return () => controller.abort()
  }, [path, read])
  return value
}

const hasUser = (body: unknown) => !!(body as { user?: unknown } | null)?.user

/** ログイン済みと分かったら true。分かるまでは false */
export const useSignedIn = () => useJson('/api/auth/get-session', hasUser, false)

export interface Pricing {
  pro: NonNullable<BillingPlans['pro']>
  limits: Record<'free' | 'pro', Readonly<PlanLimits>>
}

const readPricing = async (body: unknown): Promise<Pricing | null> => {
  if (!(body as Partial<BillingPlans> | null)?.pro) return null
  // 共有の定義（zod を含む）は、料金を載せるときにだけ読む
  const { BillingPlansSchema, PLAN_LIMITS } = await import('@hudeato/schema')
  const { pro } = BillingPlansSchema.parse(body)
  return pro && { pro, limits: PLAN_LIMITS }
}

/** 料金。課金を設定していない・取れないときは null */
export const usePricing = () => useJson<Pricing | null>('/api/v1/billing/plans', readPricing, null)

const INTERVAL_LABELS = { day: '日', week: '週', month: '月', year: '年' } as const

/** 価格は通貨の最小単位で届く（円はそのまま、ドルはセント） */
export function formatPrice({ priceAmount, priceCurrency, recurringInterval }: Pricing['pro']) {
  const format = new Intl.NumberFormat('ja-JP', {
    style: 'currency',
    currency: priceCurrency.toUpperCase(),
  })
  const digits = format.resolvedOptions().maximumFractionDigits ?? 0
  return { amount: format.format(priceAmount / 10 ** digits), interval: INTERVAL_LABELS[recurringInterval] }
}
