import { Link } from '@tanstack/react-router'
import { LuChevronDown } from 'react-icons/lu'
import { HapticOverlay } from '~/components/ui/haptic'
import { haptic } from '~/lib/haptic'
import { AccountMenu, type Account } from './AccountMenu'
import { NAV_ITEMS } from './nav-items'

/** スマホの上部。いま集めているセットと、眺める・アカウント。 */
export function Header({
  account,
  setName,
  onOpenSets,
}: {
  account: Account
  setName: string
  onOpenSets: () => void
}) {
  const BrowseIcon = NAV_ITEMS.browse.icon

  return (
    <header className="flex h-14 items-center justify-between gap-3">
      <button
        type="button"
        onClick={() => {
          haptic('light')
          onOpenSets()
        }}
        aria-haspopup="dialog"
        className="relative -ml-2 flex h-11 min-w-0 items-center gap-1.5 rounded-full px-3 transition-colors active:bg-wash"
      >
        <span className="sr-only">セットを切り替える: </span>
        <span className="truncate text-base font-medium">{setName}</span>
        <LuChevronDown aria-hidden className="shrink-0 text-ink-muted" />
        <HapticOverlay />
      </button>
      <div className="-mr-2 flex shrink-0 items-center">
        <Link
          to={NAV_ITEMS.browse.to}
          aria-label={NAV_ITEMS.browse.label}
          title={NAV_ITEMS.browse.label}
          onClick={() => haptic('light')}
          className="relative flex size-11 items-center justify-center rounded-full text-xl text-ink-muted active:bg-wash"
          activeProps={{ className: 'bg-wash text-ink' }}
        >
          <BrowseIcon aria-hidden />
          <HapticOverlay />
        </Link>
        <AccountMenu account={account} variant="icon" />
      </div>
    </header>
  )
}
