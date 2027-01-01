import { useSyncExternalStore, type ReactNode } from 'react'
import { cn } from '~/lib/cn'

const subscribeNever = () => () => {}
const isApplePlatform = () => /Mac|iPhone|iPad/.test(navigator.userAgent)

const APPLE_KEYS: Record<string, string> = { mod: '⌘', shift: '⇧', alt: '⌥' }
const OTHER_KEYS: Record<string, string> = { mod: 'Ctrl', shift: 'Shift', alt: 'Alt' }
const COMMON_KEYS: Record<string, string> = {
  enter: '↵',
  escape: 'Esc',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  space: 'Space',
  delete: 'Del',
}

export interface KbdProps {
  /** useHotkeys と同じ書き方（例: 'mod+k'）。OS に合わせた記号で出す */
  combo?: string
  children?: ReactNode
  /** 墨の面の上に置くとき */
  inverse?: boolean
  className?: string
}

/** ショートカットのヒント。タッチ端末では意味がないので出さない。 */
export function Kbd({ combo, children, inverse = false, className }: KbdProps) {
  const isApple = useSyncExternalStore(subscribeNever, isApplePlatform, () => false)
  const platformKeys = isApple ? APPLE_KEYS : OTHER_KEYS
  const label = combo
    ?.split('+')
    .map((key) => platformKeys[key] ?? COMMON_KEYS[key] ?? key.toUpperCase())
    .join(isApple ? '' : '+')

  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-md border px-1.5 font-sans text-[11px] leading-none pointer-coarse:hidden',
        inverse
          ? 'border-paper/25 text-paper/80'
          : 'border-line-strong bg-paper-raised text-ink-muted',
        className,
      )}
    >
      {children ?? label}
    </kbd>
  )
}
