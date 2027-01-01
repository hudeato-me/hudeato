import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { haptic } from '~/lib/haptic'
import { cn } from '~/lib/cn'
import { HapticOverlay } from './haptic'
import { Popover, type PopoverProps } from './Popover'

export interface MenuItem {
  id: string
  label: string
  icon?: ReactNode
  /** 右端に出すもの（Kbd など） */
  trailing?: ReactNode
  tone?: 'default' | 'danger'
  disabled?: boolean
  onSelect: () => void
}

export interface MenuProps
  extends Pick<PopoverProps, 'trigger' | 'label' | 'align' | 'side' | 'className'> {
  items: MenuItem[]
  /** 項目の上に出す情報（ログイン中のアカウントなど） */
  header?: ReactNode
}

/** 操作の一覧。矢印キー・Home・End で移り、選ぶと閉じる。 */
export function Menu({ items, header, label, className, ...popoverProps }: MenuProps) {
  return (
    <Popover {...popoverProps} label={label} haspopup="menu" className={className}>
      {({ close }) => (
        <MenuList items={items} header={header} label={label} close={close} />
      )}
    </Popover>
  )
}

function MenuList({
  items,
  header,
  label,
  close,
}: Pick<MenuProps, 'items' | 'header' | 'label'> & { close: () => void }) {
  const listRef = useRef<HTMLDivElement>(null)

  const itemElements = () =>
    Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [],
    )

  useEffect(() => {
    // 位置が決まる前（透明の間）にスクロールしないようにする
    itemElements()[0]?.focus({ preventScroll: true })
  }, [])

  const handleKeyDown = (event: KeyboardEvent) => {
    const elements = itemElements()
    const index = elements.indexOf(document.activeElement as HTMLButtonElement)
    const moves: Record<string, number> = {
      ArrowDown: (index + 1) % elements.length,
      ArrowUp: (index - 1 + elements.length) % elements.length,
      Home: 0,
      End: elements.length - 1,
    }
    if (event.key === 'Tab') {
      close()
      return
    }
    if (!(event.key in moves)) return
    event.preventDefault()
    event.stopPropagation()
    elements[moves[event.key]]?.focus()
  }

  return (
    <>
      {header && <div className="border-b border-line px-3 pb-2.5 pt-1.5">{header}</div>}
      <div ref={listRef} role="menu" aria-label={label} onKeyDown={handleKeyDown}>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            tabIndex={-1}
            disabled={item.disabled}
            onClick={() => {
              haptic('light')
              // 先に閉じてトリガーへフォーカスを戻すと、開いたダイアログの戻り先になる
              close()
              item.onSelect()
            }}
            className={cn(
              'relative flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-sm outline-none transition-colors first:mt-1 disabled:opacity-40',
              item.tone === 'danger'
                ? 'text-danger hover:bg-danger-soft focus-visible:bg-danger-soft'
                : 'text-ink hover:bg-wash focus-visible:bg-wash',
              'focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
            )}
          >
            {item.icon && (
              <span aria-hidden="true" className="text-lg opacity-70">
                {item.icon}
              </span>
            )}
            <span className="flex-1">{item.label}</span>
            {item.trailing}
            <HapticOverlay disabled={item.disabled} />
          </button>
        ))}
      </div>
    </>
  )
}
