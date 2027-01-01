import { BrushStroke } from '~/components/motion/BrushStroke'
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
  ink: 'text-ink',
  accent: 'text-accent',
  success: 'text-success',
  danger: 'text-danger',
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
      className={cn('relative h-2 w-full', className)}
    >
      {/* 下書きの薄い線の上を、墨が左から進む */}
      <BrushStroke variant="progress" className="absolute inset-0 h-full text-ink/10" />
      <BrushStroke
        variant="progress"
        progress={ratio}
        className={cn('absolute inset-0 h-full', TONES[tone])}
      />
    </div>
  )
}
