import { Link, useLocation } from '@tanstack/react-router'
import { motion } from 'motion/react'
import { LuChevronsUpDown, LuPlus, LuSearch } from 'react-icons/lu'
import { SHELF_FLIGHT_ID, useFlightTarget } from '~/components/motion/flight'
import { Button } from '~/components/ui/Button'
import { HapticOverlay } from '~/components/ui/haptic'
import { Kbd } from '~/components/ui/Kbd'
import { Popover } from '~/components/ui/Popover'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { chromeTransition, SPRING_SNAP } from '~/lib/motion'
import { AccountMenu, type Account } from './AccountMenu'
import { useCapture } from './capture-context'
import { isActivePath, NAV_ITEMS } from './nav-items'
import { WordSetList, type WordSetListProps } from './WordSetList'

const ITEM =
  'relative flex h-11 w-full items-center gap-3 rounded-control px-3 text-sm transition-colors'

export interface SidebarProps {
  account: Account
  setList: WordSetListProps
  onCreateSet: () => void
  onOpenSearch: () => void
}

/** デスクトップの左サイドバー。 */
export function Sidebar({ account, setList, onCreateSet, onOpenSearch }: SidebarProps) {
  const { pathname } = useLocation()
  const { openCapture } = useCapture()
  const selected = setList.sets.find((set) => set.id === setList.selectedId)
  // 集めた言葉の紙片がしまわれる先
  const shelfRef = useFlightTarget(SHELF_FLIGHT_ID, 'shelf')

  return (
    <aside
      // ログイン画面の紙が、この形に移ってくる
      data-enter-target
      className="sticky top-0 flex h-dvh w-64 shrink-0 flex-col gap-5 overflow-y-auto border-r border-line bg-paper-sunken px-3 pb-3 pt-5">
      <Link
        to="/dashboard"
        className="mx-2 w-fit rounded-md text-xl font-medium tracking-tight"
        style={{ fontFamily: 'Comfortaa, var(--font-sans)' }}
      >
        hudeato
      </Link>

      <Popover
        label="セットの切り替え"
        className="w-72"
        trigger={(props) => (
          <button
            type="button"
            {...props}
            onClick={() => haptic('light')}
            className="relative flex min-h-14 w-full items-center gap-2 rounded-control border border-line bg-paper-raised px-3 text-left shadow-paper transition-colors hover:border-line-strong"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] leading-tight text-ink-muted">セット</span>
              <span className="block truncate text-sm font-medium">
                {selected?.name ??
                  (setList.isLoading ? '…' : setList.isUnavailable ? '未取得' : 'セットを作る')}
              </span>
            </span>
            <LuChevronsUpDown aria-hidden className="shrink-0 text-ink-muted" />
            <HapticOverlay />
          </button>
        )}
      >
        {({ close }) => {
          const closeThen = (action: (setId: string) => void) => (setId: string) => {
            close()
            action(setId)
          }
          return (
            <>
              <WordSetList
                {...setList}
                onSelect={closeThen(setList.onSelect)}
                onOpenSettings={closeThen(setList.onOpenSettings)}
                onDelete={closeThen(setList.onDelete)}
              />
              <div className="mt-1.5 border-t border-line pt-1.5">
                <Button
                  variant="ghost"
                  block
                  icon={<LuPlus aria-hidden />}
                  onClick={() => {
                    close()
                    onCreateSet()
                  }}
                >
                  新しいセット
                </Button>
              </div>
            </>
          )
        }}
      </Popover>

      <nav aria-label="主な画面" className="flex flex-col gap-0.5">
        {Object.values(NAV_ITEMS).map((item) => {
          const isActive = isActivePath(item, pathname)
          const Icon = item.icon
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => haptic('light')}
              className={cn(
                ITEM,
                isActive ? 'font-medium text-ink' : 'text-ink-muted hover:bg-wash hover:text-ink',
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="sidebar-current"
                  aria-hidden="true"
                  transition={chromeTransition(SPRING_SNAP)}
                  className="absolute inset-0 rounded-control bg-wash-strong"
                />
              )}
              <span
                ref={item === NAV_ITEMS.list ? shelfRef : undefined}
                className="relative flex items-center gap-3"
              >
                <Icon aria-hidden className="text-lg" />
                <span>{item.label}</span>
              </span>
              <HapticOverlay />
            </Link>
          )
        })}
        <button
          type="button"
          onClick={() => {
            haptic('light')
            onOpenSearch()
          }}
          className={cn(ITEM, 'text-ink-muted hover:bg-wash hover:text-ink')}
        >
          <LuSearch aria-hidden className="text-lg" />
          <span className="flex-1 text-left">検索</span>
          <Kbd combo="mod+k" />
          <HapticOverlay />
        </button>
      </nav>

      <Button
        size="lg"
        block
        icon={<LuPlus aria-hidden className="text-lg" />}
        onClick={() => openCapture()}
        haptic="medium"
        aria-keyshortcuts="n"
        className="shrink-0"
      >
        言葉を集める
        <Kbd combo="n" inverse />
      </Button>

      <div className="mt-auto border-t border-line pt-3">
        <AccountMenu account={account} variant="row" />
      </div>
    </aside>
  )
}
