import type { ReactNode } from 'react'
import { cn } from '~/lib/cn'

export interface EmptyStateProps {
  /** react-icons などのアイコン。飾りとして扱う */
  icon?: ReactNode
  title: string
  description?: ReactNode
  /** 次の一手。空状態には必ず出す */
  action?: ReactNode
  secondaryAction?: ReactNode
  /** ページの見出しを兼ねるときは h1 にする */
  headingLevel?: 'h1' | 'h2' | 'h3'
  className?: string
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  headingLevel: Heading = 'h2',
  className,
}: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-12 text-center', className)}>
      {icon && (
        <span
          aria-hidden="true"
          className="mb-5 flex size-16 items-center justify-center rounded-full bg-wash text-2xl text-ink-muted"
        >
          {icon}
        </span>
      )}
      <Heading className="text-phrase text-[17px] font-medium text-ink">{title}</Heading>
      {description && (
        <p className="mt-2 text-phrase max-w-sm text-sm leading-relaxed text-ink-muted">{description}</p>
      )}
      {(action || secondaryAction) && (
        <div className="mt-6 flex flex-col items-center gap-2">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  )
}
