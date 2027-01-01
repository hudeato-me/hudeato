import type { ButtonHTMLAttributes, MouseEvent, ReactNode, Ref } from 'react'
import { haptic as playHaptic, type HapticVariation } from '~/lib/haptic'
import { cn } from '~/lib/cn'
import { HapticOverlay } from './haptic'
import { Spinner } from './Spinner'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

const BASE =
  'relative inline-flex select-none items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-[transform,background-color,opacity] duration-150 ease-standard active:scale-[0.97] motion-reduce:active:scale-100 disabled:pointer-events-none disabled:opacity-45 aria-disabled:opacity-70'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-paper hover:bg-ink-soft',
  secondary: 'border border-line-strong bg-paper-raised text-ink hover:bg-paper-sunken',
  ghost: 'text-ink-soft hover:bg-wash active:bg-wash-strong',
  danger: 'bg-danger text-white hover:bg-danger-strong',
}

const SIZES: Record<ButtonSize, string> = {
  // 見た目は小さくても、押せる範囲は上下に広げて 44px を保つ
  sm: 'h-9 px-4 text-[13px] before:absolute before:inset-x-0 before:-inset-y-1',
  md: 'h-11 px-5 text-sm',
  lg: 'h-13 px-6 text-[15px]',
}

interface ButtonStyleOptions {
  variant?: ButtonVariant
  size?: ButtonSize
  /** 横幅いっぱいにする */
  block?: boolean
  className?: string
}

/** Link などをボタンの見た目にするときに使う。中に <HapticOverlay /> を置くと触覚も揃う。 */
export function buttonClassName({
  variant = 'primary',
  size = 'md',
  block = false,
  className,
}: ButtonStyleOptions = {}) {
  return cn(BASE, VARIANTS[variant], SIZES[size], block && 'w-full', className)
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonStyleOptions {
  /** 実行中。二重押しを止め、スピナーを出す */
  loading?: boolean
  /** 実行中に差し替える文言。省略時は元の文言のまま */
  loadingLabel?: string
  icon?: ReactNode
  /** 押したときの触覚。false で鳴らさない */
  haptic?: HapticVariation | false
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  variant,
  size,
  block,
  loading = false,
  loadingLabel,
  icon,
  haptic = 'light',
  className,
  children,
  disabled,
  type = 'button',
  onClick,
  ref,
  ...props
}: ButtonProps) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    // disabled にするとフォーカスが外れるため、実行中は押下だけを打ち消す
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
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={handleClick}
      className={buttonClassName({ variant, size, block, className })}
      {...props}
    >
      {loading ? <Spinner /> : icon}
      {loading && loadingLabel ? loadingLabel : children}
      <HapticOverlay disabled={disabled || loading} />
    </button>
  )
}
