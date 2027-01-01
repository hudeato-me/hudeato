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
import { DURATION } from '~/lib/motion'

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

/**
 * 押した場所のそばに開く小さな面。Esc と外側のタップで閉じる（ネイティブの popover）。
 * ボタンの側を起点に開き、閉じ始めた瞬間から操作を受けない。動きは app.css が受け持つ。
 */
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
  // 閉じる動きの間も中身を残す
  const [isRendered, setIsRendered] = useState(false)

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
    const wanted = align === 'end' ? anchor.right - width : anchor.left
    const left = Math.max(VIEWPORT_MARGIN, Math.min(wanted, window.innerWidth - width - VIEWPORT_MARGIN))
    const below = anchor.bottom + GAP
    const above = anchor.top - height - GAP
    // 指定した側に収まらなければ反対側に出す
    const fitsBelow = below + height <= window.innerHeight - VIEWPORT_MARGIN
    const fitsAbove = above >= VIEWPORT_MARGIN
    const useBelow = side === 'bottom' ? fitsBelow || !fitsAbove : !fitsAbove
    panel.style.top = `${useBelow ? below : above}px`
    panel.style.left = `${left}px`
    panel.dataset.side = useBelow ? 'bottom' : 'top'
    // ボタンの中心から広がるように見せる
    const originX = Math.max(0, Math.min(anchor.left + anchor.width / 2 - left, width))
    panel.style.transformOrigin = `${originX}px ${useBelow ? 0 : height}px`
  }, [align, side])

  // 中身が描かれて大きさが決まってから、位置を決めて開く
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!isOpen || !isRendered || !panel) return
    updatePosition()
    // 開く前の状態を確定させてから切り替えると、そこから動き出す
    panel.getBoundingClientRect()
    panel.dataset.state = 'open'
  }, [isOpen, isRendered, updatePosition])

  useEffect(() => {
    if (isOpen || !isRendered) return
    const timer = setTimeout(() => setIsRendered(false), DURATION.exit * 1000)
    return () => clearTimeout(timer)
  }, [isOpen, isRendered])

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

  // 閉じ始めた面はすぐ操作を受けない（beforetoggle は閉じる前に同期で呼ばれる）
  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const handleBeforeToggle = (event: Event) => {
      const isOpening = (event as ToggleEvent).newState === 'open'
      panel.inert = !isOpening
      if (isOpening) panel.dataset.state = 'closed'
    }
    panel.addEventListener('beforetoggle', handleBeforeToggle)
    return () => panel.removeEventListener('beforetoggle', handleBeforeToggle)
  }, [])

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
        data-motion="popover"
        onToggle={(event) => {
          if (event.target !== event.currentTarget) return
          const opened = event.newState === 'open'
          setIsOpen(opened)
          if (opened) setIsRendered(true)
        }}
        className={cn(
          'fixed inset-auto m-0 max-h-[70dvh] min-w-44 overflow-y-auto rounded-card border border-line bg-paper-raised p-1.5 text-ink shadow-float',
          className,
        )}
      >
        {isRendered && children({ close })}
      </div>
    </>
  )
}
