import { createFileRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { LegalPage, legalRoute } from '~/components/public/LegalPage'
import { formatPrice, usePricing } from '~/components/lp/use-lp-data'
import { OPERATOR } from '~/config/site'

// 【公開前に運営者の確認が必要】
// 決済に使う Polar は販売を代行する事業者（Merchant of Record）なので、「販売事業者」をだれにするかも含めて確かめること

export const Route = createFileRoute('/legal/commerce')({
  ...legalRoute('commerce', '/legal/commerce', '特定商取引法に基づく表記'),
  component: Commerce,
})

function Commerce() {
  const pricing = usePricing()
  const price = pricing && formatPrice(pricing.pro)

  const rows: [string, ReactNode][] = [
    ['販売事業者', OPERATOR.name],
    ['運営統括責任者', OPERATOR.representative],
    ['所在地', OPERATOR.address],
    ['電話番号', OPERATOR.phone],
    ['メールアドレス', <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>],
    [
      '販売価格',
      price ? `有料プラン（Pro）は ${price.amount} / ${price.interval}` : '有料プランの申し込み画面に表示する価格',
    ],
    ['商品代金以外に必要な料金', '本サービスを使うための通信料は利用者の負担です。'],
    ['支払方法', 'クレジットカードなど、決済事業者（Polar）の支払い画面で選べる方法'],
    ['支払時期', '申し込みのときに支払い、その後は契約の更新のたびに支払います。'],
    ['提供の時期', '支払いの手続きが終わると、すぐに利用できます。'],
    [
      '解約',
      '設定画面からいつでも解約できます。解約すると次の更新は行われず、支払い済みの期間の終わりまで利用できます。',
    ],
    ['返品・返金', OPERATOR.refundPolicy],
    ['動作環境', '最新版の主なブラウザ（Chrome、Safari、Edge、Firefox）'],
  ]

  return (
    <LegalPage title="特定商取引法に基づく表記">
      <dl>
        {rows.map(([term, value]) => (
          <div key={term} className="grid gap-x-6 border-t border-line py-3 sm:grid-cols-[11rem_1fr]">
            <dt className="text-sm text-ink-muted sm:text-[0.95rem]">{term}</dt>
            <dd className="text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </LegalPage>
  )
}
