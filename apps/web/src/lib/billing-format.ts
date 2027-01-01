import type { BillingPlans } from '@hudeato/schema'

const INTERVALS = { day: '日', week: '週', month: '月', year: '年' }

/** '¥500 / 月'。priceAmount は通貨の最小単位で届く */
export function formatPrice(price: NonNullable<BillingPlans['pro']>): string {
    const currency = price.priceCurrency.toUpperCase()
    const digits =
        new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
            .maximumFractionDigits ?? 2
    const amount = price.priceAmount / 10 ** digits
    const shown = Number.isInteger(amount) ? 0 : digits
    const format = new Intl.NumberFormat('ja-JP', {
        style: 'currency',
        currency,
        minimumFractionDigits: shown,
        maximumFractionDigits: shown,
    })
    return `${format.format(amount)} / ${INTERVALS[price.recurringInterval]}`
}

export const formatDate = (iso: string | Date) =>
    new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' }).format(
        new Date(iso),
    )
