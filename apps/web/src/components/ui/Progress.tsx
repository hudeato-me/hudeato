import { cn } from '~/lib/cn'

export interface ProgressProps {
  value: number
  max?: number
  /** 何の進み具合か（読み上げ用） */
  label: string
  /** 読み上げる値。例: '10問中3問' */
  valueText?: string
  tone?: 'ink' | 'accent' | 'success' | 'danger'
  className?: string
}

const TONES = {
  ink: 'bg-ink',
  accent: 'bg-accent',
  success: 'bg-success',
  danger: 'bg-danger',
}

export function Progress({
  value,
  max = 100,
  label,
  valueText,
  tone = 'ink',
  className,
}: ProgressProps) {
  const ratio = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(Math.max(value, 0), max)}
      aria-valuetext={valueText}
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-wash-strong', className)}
    >
      <div
        className={cn(
          'h-full w-full origin-left rounded-full transition-transform duration-300 ease-brush motion-reduce:transition-none',
          TONES[tone],
        )}
        style={{ transform: `scaleX(${ratio})` }}
      />
    </div>
  )
}
