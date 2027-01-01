import type { ButtonHTMLAttributes, MouseEvent, ReactNode, Ref } from 'react'
import { haptic as playHaptic, type HapticVariation } from '~/lib/haptic'
import { cn } from '~/lib/cn'
import { HapticOverlay } from './haptic'
import { Spinner } from './Spinner'
import type { ButtonSize, ButtonVariant } from './Button'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-paper hover:bg-ink-soft',
  secondary: 'border border-line-strong bg-paper-raised text-ink hover:bg-paper-sunken',
  ghost: 'text-ink-muted hover:bg-wash hover:text-ink active:bg-wash-strong',
  danger: 'text-danger hover:bg-danger-soft',
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'size-9 text-base before:absolute before:-inset-1',
  md: 'size-11 text-xl',
  lg: 'size-13 text-2xl',
}

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** 何が起きるかをそのまま書く。読み上げとマウスオーバーの説明になる */
  label: string
  icon: ReactNode
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  haptic?: HapticVariation | false
  ref?: Ref<HTMLButtonElement>
}

export function IconButton({
  label,
  icon,
  variant = 'ghost',
  size = 'md',
  loading = false,
  haptic = 'light',
  className,
  disabled,
  type = 'button',
  title,
  onClick,
  ref,
  ...props
}: IconButtonProps) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      event.preventDefault()
      return
    }
    if (haptic) playHaptic(haptic)
    onClick?.(event)
  }

  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={title ?? label}
      disabled={disabled}
      aria-busy={loading || undefined}
      onClick={handleClick}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full transition-[transform,background-color,color] duration-150 ease-standard active:scale-[0.92] motion-reduce:active:scale-100 disabled:pointer-events-none disabled:opacity-40',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      <span aria-hidden="true" className="contents">
        {loading ? <Spinner /> : icon}
      </span>
      <HapticOverlay disabled={disabled || loading} />
    </button>
  )
}
