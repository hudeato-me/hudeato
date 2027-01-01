import { animate, AnimatePresence, MotionConfig, motion, useMotionValue } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { LuCircleAlert, LuCircleCheck, LuX } from 'react-icons/lu'
import { useOverlayHost } from '~/hooks/use-overlay-host'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { useTopModal } from '~/lib/overlay-stack'
import { DISMISS, DURATION, EASE_OUT, OFFSET, SPRING_UI, TRANSITION } from '~/lib/motion'
import { MAX_TOASTS, type ToastItem } from './toast'

const DEFAULT_LIFETIME_MS = 4000
const ACTIONABLE_LIFETIME_MS = 7000
// 時間を止めて再開したときに、読む間もなく消えないようにする
const MIN_REMAINING_MS = 1000
// 後ろの紙がずれる量と、小さくなる割合。重なりは1枚だけ見せる
const PEEK_OFFSET = 8
const PEEK_SCALE = 0.05
const EXPANDED_GAP = 8
const TOAST_GAP = 8

const useDocumentHidden = () => {
  const [isHidden, setHidden] = useState(false)
  useEffect(() => {
    const update = () => setHidden(document.visibilityState === 'hidden')
    update()
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  return isHidden
}

/**
 * スマホでシートが開いている間は、中の項目に重ならないようシートの上へ出す。
 * 上に入りきらないとき、集める面では画面の上端へ出し、ほかの面では元の場所のままにする
 * （高いシートの上端には閉じるボタンがある）。戻り値は置き場所の bottom
 */
function useClearOfSheet(height: number) {
  const modal = useTopModal()
  const [sheet, setSheet] = useState<{ height: number; isCapture: boolean } | null>(null)
  const isVisible = height > 0

  useLayoutEffect(() => {
    const panel = isVisible ? modal?.querySelector<HTMLElement>('[data-sheet-panel]') : null
    if (!modal || !panel) return setSheet(null)
    const update = () => {
      // キーボードの分は、ダイアログの下の余白になっている
      const keyboard = parseFloat(modal.style.paddingBottom) || 0
      const isWide = window.matchMedia('(min-width: 1024px)').matches
      setSheet(
        isWide
          ? null
          : { height: panel.offsetHeight + keyboard, isCapture: !!panel.querySelector('[data-capture]') },
      )
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(panel)
    observer.observe(modal)
    return () => observer.disconnect()
  }, [modal, isVisible])

  if (sheet === null) return undefined
  if (window.innerHeight - sheet.height >= height + TOAST_GAP * 2) return `${sheet.height + TOAST_GAP}px`
  return sheet.isCapture ? `calc(100dvh - env(safe-area-inset-top) - ${height + TOAST_GAP}px)` : undefined
}

export function ToastViewport({
  toasts,
  dismiss,
}: {
  toasts: ToastItem[]
  dismiss: (id: string) => void
}) {
  const host = useOverlayHost()
  const isHidden = useDocumentHidden()
  const [isPointerOver, setPointerOver] = useState(false)
  const [hasFocus, setFocus] = useState(false)
  const [heights, setHeights] = useState<Record<string, number>>({})
  const isExpanded = (isPointerOver || hasFocus) && toasts.length > 1
  const isPaused = isPointerOver || hasFocus || isHidden

  // 全部消えたら、触れたままの印が残らないようにする
  useEffect(() => {
    if (toasts.length === 0) {
      setPointerOver(false)
      setFocus(false)
    }
  }, [toasts.length])

  const measure = useCallback((id: string, height: number) => {
    setHeights((current) => (current[id] === height ? current : { ...current, [id]: height }))
  }, [])

  const newest = toasts[toasts.length - 1]
  const bottom = useClearOfSheet(newest ? (heights[newest.id] ?? 0) : 0)

  if (!host) return null

  // 手前（新しい順）から積み上げる位置
  let stacked = 0
  const placements = [...toasts].reverse().map((toast, depth) => {
    const y = isExpanded ? -stacked : -depth * PEEK_OFFSET
    stacked += (heights[toast.id] ?? 0) + EXPANDED_GAP
    return { toast, depth, y }
  })

  return createPortal(
    <div
      style={{ bottom }}
      className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)_+_6rem)] z-[300] flex justify-center px-4 lg:bottom-6"
    >
      <div
        className="relative h-0 w-full max-w-sm"
        onPointerEnter={(event) => {
          if (event.pointerType !== 'touch') setPointerOver(true)
        }}
        onPointerLeave={() => setPointerOver(false)}
        onFocus={() => setFocus(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false)
        }}
      >
        <MotionConfig reducedMotion="user">
          <AnimatePresence initial>
            {placements.reverse().map(({ toast, depth, y }) => (
              <ToastCard
                key={toast.id}
                toast={toast}
                depth={depth}
                y={y}
                isExpanded={isExpanded}
                isPaused={isPaused}
                dismiss={dismiss}
                measure={measure}
              />
            ))}
          </AnimatePresence>
        </MotionConfig>
      </div>
    </div>,
    host,
  )
}

function ToastCard({
  toast,
  depth,
  y,
  isExpanded,
  isPaused,
  dismiss,
  measure,
}: {
  toast: ToastItem
  depth: number
  y: number
  isExpanded: boolean
  isPaused: boolean
  dismiss: (id: string) => void
  measure: (id: string, height: number) => void
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const x = useMotionValue(0)
  const dragRef = useRef<{ startX: number; isMoving: boolean } | null>(null)
  const [isDragging, setDragging] = useState(false)
  const lifetime =
    toast.duration ??
    (toast.action || toast.tone === 'danger' ? ACTIONABLE_LIFETIME_MS : DEFAULT_LIFETIME_MS)
  const remainingRef = useRef(lifetime)
  const revisionRef = useRef(toast.revision)

  const close = () => {
    toast.onClose?.()
    dismiss(toast.id)
  }
  const closeRef = useRef(close)
  closeRef.current = close

  // 触れている・フォーカスがある・画面を離れている間は時間を止める
  useEffect(() => {
    if (revisionRef.current !== toast.revision) {
      revisionRef.current = toast.revision
      remainingRef.current = lifetime
    }
    if (isPaused || isDragging) return
    const startedAt = Date.now()
    const timer = setTimeout(() => closeRef.current(), remainingRef.current)
    return () => {
      clearTimeout(timer)
      remainingRef.current = Math.max(MIN_REMAINING_MS, remainingRef.current - (Date.now() - startedAt))
    }
  }, [isPaused, isDragging, toast.revision, lifetime])

  useLayoutEffect(() => {
    const card = cardRef.current
    if (!card) return
    measure(toast.id, card.offsetHeight)
    const observer = new ResizeObserver(() => measure(toast.id, card.offsetHeight))
    observer.observe(card)
    return () => observer.disconnect()
  }, [measure, toast.id])

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('button')) return
    x.stop()
    dragRef.current = { startX: event.clientX - x.get(), isMoving: false }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging(true)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (drag) x.set(event.clientX - drag.startX)
  }

  const handlePointerUp = () => {
    if (!dragRef.current) return
    dragRef.current = null
    setDragging(false)
    const distance = x.get()
    const velocity = x.getVelocity()
    const isThrown =
      Math.abs(velocity) > DISMISS.toastVelocity && Math.sign(velocity) === Math.sign(distance || velocity)
    if (Math.abs(distance) > DISMISS.toastDistance || isThrown) {
      const direction = Math.sign(isThrown ? velocity : distance)
      const away = direction * (cardRef.current?.offsetWidth ?? window.innerWidth)
      void animate(x, away, { ...SPRING_UI, velocity, restDelta: 4, restSpeed: 100 }).then(() =>
        closeRef.current(),
      )
      haptic('light')
      return
    }
    animate(x, 0, { ...SPRING_UI, velocity })
  }

  const isBehind = depth > 0 && !isExpanded

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, y: OFFSET.toast }}
      animate={{
        opacity: depth > 1 && !isExpanded ? 0 : 1,
        y,
        scale: isExpanded ? 1 : 1 - depth * PEEK_SCALE,
        transition: { duration: DURATION.toastEnter, ease: EASE_OUT },
      }}
      exit={{
        opacity: 0,
        y: y + OFFSET.toast,
        transition: { ...TRANSITION.exit, duration: DURATION.toastExit },
      }}
      style={{ x, zIndex: MAX_TOASTS - depth }}
      inert={isBehind}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      data-toast
      className="pointer-events-auto absolute inset-x-0 bottom-0 origin-bottom touch-pan-y select-none rounded-card border border-line-strong bg-paper-raised text-sm text-ink shadow-float"
    >
      {/* 後ろの紙は縁だけを見せる。差し替えた文言は重ねずに浮かび上がらせる */}
      <div
        key={toast.revision}
        className={cn(
          'flex min-h-13 animate-ink-appear items-center gap-3 py-1.5 pl-4 pr-1.5 transition-opacity',
          isBehind && 'opacity-0',
        )}
      >
        {toast.tone === 'success' && (
          <LuCircleCheck aria-hidden className="shrink-0 text-lg text-success" />
        )}
        {toast.tone === 'danger' && (
          <LuCircleAlert aria-hidden className="shrink-0 text-lg text-danger" />
        )}
        <span className="min-w-0 flex-1 py-1.5 leading-snug [overflow-wrap:anywhere] [word-break:auto-phrase]">{toast.message}</span>
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              haptic('medium')
              toast.action?.onAction()
              dismiss(toast.id)
            }}
            className="h-10 shrink-0 rounded-full px-4 font-medium text-accent transition-colors hover:bg-accent-soft"
          >
            {toast.action.label}
          </button>
        )}
        <button
          type="button"
          aria-label="通知を閉じる"
          onClick={close}
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-wash"
        >
          <LuX aria-hidden />
        </button>
      </div>
    </motion.div>
  )
}
