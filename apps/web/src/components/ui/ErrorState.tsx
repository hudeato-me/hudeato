import type { ReactNode } from 'react'
import { LuRotateCw, LuTriangleAlert } from 'react-icons/lu'
import { cn } from '~/lib/cn'
import { Button } from './Button'

export interface ErrorStateProps {
  /** 何が起きたか */
  title: string
  /** どうすればよいか */
  description?: ReactNode
  onRetry?: () => void
  isRetrying?: boolean
  retryLabel?: string
  secondaryAction?: ReactNode
  icon?: ReactNode
  headingLevel?: 'h1' | 'h2' | 'h3'
  className?: string
}

export function ErrorState({
  title,
  description = '通信環境を確認して、もう一度お試しください。',
  onRetry,
  isRetrying = false,
  retryLabel = 'もう一度読み込む',
  secondaryAction,
  icon,
  headingLevel: Heading = 'h2',
  className,
}: ErrorStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-12 text-center', className)}>
      <span
        aria-hidden="true"
        className="mb-5 flex size-16 items-center justify-center rounded-full bg-danger-soft text-2xl text-danger"
      >
        {icon ?? <LuTriangleAlert />}
      </span>
      <div role="alert">
        <Heading className="text-phrase text-[17px] font-medium text-ink">{title}</Heading>
        {description && (
          <p className="mt-2 text-phrase max-w-sm text-sm leading-relaxed text-ink-muted">{description}</p>
        )}
      </div>
      {(onRetry || secondaryAction) && (
        <div className="mt-6 flex flex-col items-center gap-2">
          {onRetry && (
            <Button onClick={onRetry} loading={isRetrying} icon={<LuRotateCw aria-hidden />}>
              {retryLabel}
            </Button>
          )}
          {secondaryAction}
        </div>
      )}
    </div>
  )
}
