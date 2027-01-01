import { Link, useLocation } from '@tanstack/react-router'
import { motion } from 'motion/react'
import { LuPlus, LuSearch } from 'react-icons/lu'
import { HapticOverlay } from '~/components/ui/haptic'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { EASE_BRUSH } from '~/lib/motion'
import { useCapture } from './capture-context'
import { isActivePath, NAV_ITEMS, type NavItem } from './nav-items'

const SLOT =
  'relative flex h-13 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] leading-none transition-[color,transform] active:scale-[0.94] motion-reduce:active:scale-100'

/** スマホの下部ナビ。中央が「言葉を集める」。 */
export function Footer({ onOpenSearch }: { onOpenSearch: () => void }) {
  const { pathname } = useLocation()
  const { openCapture } = useCapture()

  const renderLink = (item: NavItem) => {
    const isActive = isActivePath(item, pathname)
    const Icon = item.icon
    return (
      <Link
        to={item.to}
        aria-current={isActive ? 'page' : undefined}
        onClick={() => haptic('light')}
        className={cn(SLOT, isActive ? 'font-medium text-ink' : 'text-ink-muted')}
      >
        {isActive && (
          <motion.span
            layoutId="footer-current"
            aria-hidden="true"
            transition={{ duration: 0.25, ease: EASE_BRUSH }}
            className="absolute inset-0 rounded-full bg-wash"
          />
        )}
        <Icon aria-hidden className="relative text-xl" />
        <span className="relative">{item.label}</span>
        <HapticOverlay />
      </Link>
    )
  }

  return (
    <motion.nav
      aria-label="主な画面"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ duration: 0.25, ease: EASE_BRUSH }}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]"
    >
      <div className="pointer-events-auto mx-auto flex h-16 max-w-[406px] items-center gap-1 rounded-full border border-line bg-paper-raised/95 px-1.5 shadow-float backdrop-blur-md">
        {renderLink(NAV_ITEMS.home)}
        {renderLink(NAV_ITEMS.list)}
        <button
          type="button"
          aria-label="言葉を集める"
          onClick={() => {
            haptic('medium')
            openCapture()
          }}
          className="relative mx-1 flex size-14 shrink-0 items-center justify-center rounded-full bg-ink text-2xl text-paper shadow-paper transition-transform active:scale-[0.92] motion-reduce:active:scale-100"
        >
          <LuPlus aria-hidden />
          <HapticOverlay />
        </button>
        {renderLink(NAV_ITEMS.study)}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            haptic('light')
            onOpenSearch()
          }}
          className={cn(SLOT, 'text-ink-muted')}
        >
          <LuSearch aria-hidden className="text-xl" />
          <span>検索</span>
          <HapticOverlay />
        </button>
      </div>
    </motion.nav>
  )
}
