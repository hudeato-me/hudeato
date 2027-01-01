import { Link } from '@tanstack/react-router'
import { LEGAL_PAGES } from '~/config/site'
import { cn } from '~/lib/cn'

const PAGES = [
  { to: '/terms', label: '利用規約', available: LEGAL_PAGES.terms },
  { to: '/privacy', label: 'プライバシーポリシー', available: LEGAL_PAGES.privacy },
  { to: '/legal/commerce', label: '特定商取引法に基づく表記', available: LEGAL_PAGES.commerce },
] as const

/** 載せる事実がそろっていて公開できる規約類（公開ページの足元と設定で同じものを出す） */
export const publishedLegalPages = () => PAGES.filter((page) => page.available)

/** 公開できる規約類へのリンク。1つも公開していなければ何も出さない */
export function LegalLinks({ className }: { className?: string }) {
  const pages = publishedLegalPages()
  if (pages.length === 0) return null
  return (
    <nav aria-label="規約とポリシー" className={cn('flex flex-wrap justify-center gap-x-5', className)}>
      {pages.map((page) => (
        <Link
          key={page.to}
          to={page.to}
          className="inline-flex min-h-11 items-center rounded-sm underline-offset-4 hover:underline"
        >
          {page.label}
        </Link>
      ))}
    </nav>
  )
}
