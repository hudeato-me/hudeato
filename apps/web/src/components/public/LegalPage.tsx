import { Link, notFound } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { LEGAL_PAGES, SITE_URL } from '~/config/site'
import { seo } from '~/utils/seo'
import { LegalLinks } from './LegalLinks'

type PageKey = keyof typeof LEGAL_PAGES

/** 規約類の3ページに共通のルート設定。運営者の情報がそろうまでは「見つかりません」にする */
export const legalRoute = (key: PageKey, path: string, title: string) => ({
  beforeLoad: () => {
    if (!LEGAL_PAGES[key]) throw notFound()
  },
  head: () => ({
    meta: seo({
      title: `${title} - hudeato`,
      description: `hudeato の${title}`,
      url: `${SITE_URL}${path}`,
    }),
    links: [{ rel: 'canonical', href: `${SITE_URL}${path}` }],
  }),
})

/** 読み物のページ。本文は端末の書体で、幅を抑えて読みやすくする */
export function LegalPage({ title, effectiveDate, children }: { title: string; effectiveDate?: string; children: ReactNode }) {
  return (
    <div className="font-device min-h-dvh bg-paper px-5 text-ink-soft">
      <header className="mx-auto flex max-w-2xl items-center pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link to="/" className="flex min-h-11 items-center rounded-sm">
          <img src="/logo.webp" alt="hudeato.me のトップへ" width={367} height={128} className="h-11 w-auto" />
        </Link>
      </header>
      <main className="mx-auto max-w-2xl pt-8 pb-16">
        <h1 className="font-lp text-2xl leading-snug font-medium text-ink">{title}</h1>
        {effectiveDate && <p className="mt-2 text-sm text-ink-muted">制定日: {effectiveDate}</p>}
        <div className="mt-8 flex flex-col gap-9 text-[0.95rem] leading-loose [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:leading-snug [&_h2]:font-medium [&_h2]:text-ink [&_li]:mt-1.5 [&_p+p]:mt-3 [&_ul+p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      </main>
      <footer className="mx-auto max-w-2xl border-t border-line pt-4 pb-[max(2rem,env(safe-area-inset-bottom))] text-xs text-ink-muted">
        <LegalLinks />
      </footer>
    </div>
  )
}
