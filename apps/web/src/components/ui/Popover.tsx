import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
  type RefCallback,
} from 'react'
import { cn } from '~/lib/cn'

export interface PopoverTriggerProps {
  ref: RefCallback<HTMLButtonElement>
  popoverTarget: string
  'aria-expanded': boolean
  'aria-controls': string
  'aria-haspopup': 'dialog' | 'menu'
}

export interface PopoverProps {
  /** 受け取った props を button（Button・IconButton でもよい）にそのまま渡す */
  trigger: (props: PopoverTriggerProps) => ReactNode
  children: (controls: { close: () => void }) => ReactNode
  /** 開いた面の名前（読み上げ用） */
  label: string
  align?: 'start' | 'end'
  side?: 'top' | 'bottom'
  haspopup?: 'dialog' | 'menu'
  className?: string
  panelProps?: HTMLAttributes<HTMLDivElement>
}

const VIEWPORT_MARGIN = 8
const GAP = 6

/** 押した場所のそばに開く小さな面。Esc と外側のタップで閉じる（ネイティブの popover）。 */
export function Popover({
  trigger,
  children,
  label,
  align = 'start',
  side = 'bottom',
  haspopup = 'dialog',
  className,
  panelProps,
}: PopoverProps) {
  const id = useId()
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)

  const setTrigger = useCallback((element: HTMLButtonElement | null) => {
    triggerRef.current = element
  }, [])

  const close = useCallback(() => {
    const panel = panelRef.current
    if (!panel?.matches(':popover-open')) return
    const hadFocus = panel.contains(document.activeElement)
    panel.hidePopover()
    if (hadFocus) triggerRef.current?.focus()
  }, [])

  const updatePosition = useCallback(() => {
    const anchor = triggerRef.current?.getBoundingClientRect()
    const panel = panelRef.current
    if (!anchor || !panel) return
    const { offsetWidth: width, offsetHeight: height } = panel
    const left = align === 'end' ? anchor.right - width : anchor.left
    const below = anchor.bottom + GAP
    const above = anchor.top - height - GAP
    // 指定した側に収まらなければ反対側に出す
    const fitsBelow = below + height <= window.innerHeight - VIEWPORT_MARGIN
    const fitsAbove = above >= VIEWPORT_MARGIN
    const top = side === 'bottom' ? (fitsBelow || !fitsAbove ? below : above) : fitsAbove ? above : below
    setPosition({
      top,
      left: Math.max(
        VIEWPORT_MARGIN,
        Math.min(left, window.innerWidth - width - VIEWPORT_MARGIN),
      ),
    })
  }, [align, side])

  useLayoutEffect(() => {
    if (isOpen) updatePosition()
    else setPosition(null)
  }, [isOpen, updatePosition])

  useEffect(() => {
    if (!isOpen) return
    // 古い iOS は外側のタップで popover が閉じないため、自分でも閉じる
    const handlePointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return
      close()
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [isOpen, close, updatePosition])

  return (
    <>
      {trigger({
        ref: setTrigger,
        popoverTarget: id,
        'aria-expanded': isOpen,
        'aria-controls': id,
        'aria-haspopup': haspopup,
      })}
      <div
        {...panelProps}
        ref={panelRef}
        id={id}
        popover="auto"
        role={haspopup === 'dialog' ? 'dialog' : undefined}
        aria-label={haspopup === 'dialog' ? label : undefined}
        onToggle={(event) => {
          if (event.target === event.currentTarget) setIsOpen(event.newState === 'open')
        }}
        style={position ?? undefined}
        className={cn(
          'fixed inset-auto m-0 max-h-[70dvh] min-w-44 overflow-y-auto rounded-card border border-line bg-paper-raised p-1.5 text-ink shadow-float transition-[opacity,transform] duration-150 ease-brush',
          position ? 'opacity-100' : 'translate-y-1 opacity-0',
          className,
        )}
      >
        {isOpen && children({ close })}
      </div>
    </>
  )
}
