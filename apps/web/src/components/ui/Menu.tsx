import { animate, motion, useMotionValue } from 'motion/react'
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { haptic } from '~/lib/haptic'
import { cn } from '~/lib/cn'
import { isKeyboardInput, prefersReducedMotion, SPRING_SNAP } from '~/lib/motion'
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
  // 指している項目の下を滑る面。キーボードで移るときは瞬時に置く
  const highlightY = useMotionValue(0)
  const highlightHeight = useMotionValue(0)
  const highlightOpacity = useMotionValue(0)
  const highlightRef = useRef<HTMLSpanElement>(null)

  const highlight = (element: HTMLElement) => {
    const isVisible = highlightOpacity.get() > 0
    highlightHeight.jump(element.offsetHeight)
    if (isVisible && !isKeyboardInput() && !prefersReducedMotion()) {
      animate(highlightY, element.offsetTop, SPRING_SNAP)
    } else {
      highlightY.jump(element.offsetTop)
    }
    highlightOpacity.jump(1)
    highlightRef.current?.toggleAttribute('data-danger', element.dataset.tone === 'danger')
  }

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
      <div
        ref={listRef}
        role="menu"
        aria-label={label}
        onKeyDown={handleKeyDown}
        onPointerLeave={() => highlightOpacity.jump(0)}
        className="relative"
      >
        <motion.span
          ref={highlightRef}
          aria-hidden="true"
          style={{ y: highlightY, height: highlightHeight, opacity: highlightOpacity }}
          className="pointer-events-none absolute inset-x-0 top-0 rounded-control bg-wash data-danger:bg-danger-soft"
        />
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-tone={item.tone}
            disabled={item.disabled}
            onPointerMove={(event) => {
              if (event.pointerType !== 'touch') highlight(event.currentTarget)
            }}
            onFocus={(event) => {
              if (isKeyboardInput()) highlight(event.currentTarget)
            }}
            onClick={() => {
              haptic('light')
              // 先に閉じてトリガーへフォーカスを戻すと、開いたダイアログの戻り先になる
              close()
              item.onSelect()
            }}
            className={cn(
              'relative flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-sm outline-none first:mt-1 disabled:opacity-40',
              item.tone === 'danger' ? 'text-danger active:bg-danger-soft' : 'text-ink active:bg-wash',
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
