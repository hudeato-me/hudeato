import { Link } from '@tanstack/react-router'
import { buttonClassName } from '~/components/ui/Button'
import { SectionHeading } from './SectionHeading'
import { formatPrice, type Pricing } from './use-lp-data'

const limit = (value: number | null, unit: string) =>
  value === null ? '無制限' : `${value.toLocaleString('ja-JP')}${unit}まで`

const rows = (limits: Pricing['limits']['free']) => [
  ['言葉', limit(limits.words, '語')],
  ['セット', limit(limits.sets, 'つ')],
  ['AI の補完', limits.aiCompletionsPerMonth === null ? '無制限' : `月${limit(limits.aiCompletionsPerMonth, '回')}`],
]

export function PricingSection({ pricing, signedIn }: { pricing: Pricing; signedIn: boolean }) {
  const price = formatPrice(pricing.pro)
  const plans = [
    { name: '無料', amount: formatPrice({ ...pricing.pro, priceAmount: 0 }).amount, suffix: '', limits: pricing.limits.free },
    { name: 'Pro', amount: price.amount, suffix: ` / ${price.interval}`, limits: pricing.limits.pro },
  ]

  return (
    <section aria-labelledby="pricing-heading" className="w-full">
      <SectionHeading id="pricing-heading" eyebrow="PRICING" title="無料でも、|たっぷり。" />
      <ul className="mt-12 grid gap-4 sm:grid-cols-2">
        {plans.map((plan) => (
          <li key={plan.name} className="rounded-[28px] bg-white p-6 ring-1 ring-slate-900/8 sm:p-8">
            <h3 className="font-lp text-lg font-bold text-slate-800">{plan.name}</h3>
            <p className="mt-2 text-slate-800">
              <span className="text-3xl tabular-nums">{plan.amount}</span>
              <span className="text-sm text-slate-600">{plan.suffix}</span>
            </p>
            <dl className="mt-5 flex flex-col text-sm">
              {rows(plan.limits).map(([term, value]) => (
                <div key={term} className="flex justify-between border-t border-slate-900/6 py-2.5">
                  <dt className="text-slate-600">{term}</dt>
                  <dd className="text-slate-800">{value}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-center">
        <Link
          to={signedIn ? '/settings' : '/login'}
          className={buttonClassName({ variant: 'secondary' })}
        >
          {signedIn ? '設定でプランを確かめる' : '無料ではじめる'}
        </Link>
      </p>
    </section>
  )
}
