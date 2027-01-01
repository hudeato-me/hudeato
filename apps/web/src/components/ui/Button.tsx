import type { ButtonHTMLAttributes, MouseEvent, ReactNode, Ref } from 'react'
import { haptic as playHaptic, type HapticVariation } from '~/lib/haptic'
import { cn } from '~/lib/cn'
import { HapticOverlay } from './haptic'
import { InkWaiting } from './InkWaiting'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

const BASE =
  'relative inline-flex select-none items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-[transform,background-color,opacity] active:scale-[0.97] motion-reduce:active:scale-100 disabled:pointer-events-none disabled:opacity-45 aria-disabled:opacity-70'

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
  /** 実行中。二重押しを止め、下辺に墨の線を伸ばす */
  loading?: boolean
  /** 実行中に差し替える文言。省略時は元の文言のまま。幅はどちらでも変わらない */
  loadingLabel?: string
  /** 完了。文言の代わりにチェックを一筆で描く。戻すのは呼び出し側 */
  done?: boolean
  /** 完了の読み上げ */
  doneLabel?: string
  icon?: ReactNode
  /** 押したときの触覚。false で鳴らさない */
  haptic?: HapticVariation | false
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  variant,
  size,
  block,
  loading,
  loadingLabel,
  done,
  doneLabel = '完了しました',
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
    if (loading || done) {
      event.preventDefault()
      return
    }
    if (haptic) playHaptic(haptic)
    onClick?.(event)
  }
  // 状態を持つボタンは、すべての文言を同じ升に重ねて、いちばん広い幅を保つ
  const hasStates = loading !== undefined || done !== undefined
  const swapsLabel = loading && !!loadingLabel && !done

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
      {hasStates ? (
        <span className="grid place-items-center [&>*]:col-start-1 [&>*]:row-start-1">
          <span className={cn('flex items-center gap-2', (swapsLabel || done) && 'invisible')}>
            {icon}
            {children}
          </span>
          {loadingLabel && (
            <span className={cn('flex items-center', !swapsLabel && 'invisible')}>{loadingLabel}</span>
          )}
          {done && (
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none">
              <path
                d="M4.5 12.8c2 1.4 3.6 3.1 5 5.2 2.6-4.9 5.8-8.6 10-11.6"
                pathLength={1}
                stroke="currentColor"
                strokeWidth={2.4}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="animate-ink-check"
              />
            </svg>
          )}
        </span>
      ) : (
        <>
          {icon}
          {children}
        </>
      )}
      {loading && !done && (
        <InkWaiting className="pointer-events-none absolute inset-x-5 bottom-1.5 w-auto" />
      )}
      {hasStates && (
        <span role="status" className="sr-only">
          {done ? doneLabel : ''}
        </span>
      )}
      <HapticOverlay disabled={disabled || loading || done} />
    </button>
  )
}
