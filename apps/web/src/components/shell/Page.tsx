import type { ReactNode } from 'react'
import { cn } from '~/lib/cn'

const WIDTHS = {
  // 1列で読む・集中する画面
  narrow: 'max-w-[30rem]',
  default: 'max-w-[60rem]',
  // 2ペインやグリッド
  wide: 'max-w-[80rem]',
  full: 'max-w-none',
}

/** ページの本文の幅。スマホはどれも同じで、デスクトップで差が出る。 */
export function PageContainer({
  width = 'default',
  className,
  children,
}: {
  width?: keyof typeof WIDTHS
  className?: string
  children: ReactNode
}) {
  return <div className={cn('mx-auto w-full', WIDTHS[width], className)}>{children}</div>
}

/** ページの見出し。スマホで見出しが要らない画面は desktopOnly にする（読み上げには残る）。 */
export function PageHeader({
  title,
  description,
  actions,
  desktopOnly = false,
  className,
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
  desktopOnly?: boolean
  className?: string
}) {
  return (
    <header
      className={cn(
        'mb-5 flex items-end justify-between gap-4 lg:mb-8',
        desktopOnly && 'max-lg:sr-only',
        className,
      )}
    >
      <div className="min-w-0">
        <h1 className="text-lg font-medium lg:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  )
}
