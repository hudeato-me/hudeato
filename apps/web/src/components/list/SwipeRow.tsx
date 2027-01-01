import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { LuCheck, LuRotateCcw, LuTrash2 } from 'react-icons/lu'
import { HapticOverlay } from '~/components/ui/haptic'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { prefersReducedMotion, SPRING_ROW, SWIPE, TRANSITION } from '~/lib/motion'

// 開いている行は1つだけ。ほかの行に触れたら閉じる
let closeOpenRow: (() => void) | null = null

// 指の動きが横か縦かを決めるまでの遊び(px)
const AXIS_SLOP = 8

interface Drag {
  pointerId: number
  x: number
  y: number
  base: number
  isHorizontal: boolean
  /** 離すと実行する位置を超えている */
  isArmed: boolean
}

/**
 * 行の横スワイプ。右へ払うと「覚えた」、左へ払うと「削除」。
 * 縦のスクロールはブラウザに任せ、横に動き出した指だけを追う。途中で掴み直せる
 */
export function SwipeRow({
  isMastered,
  onToggleMastered,
  onDelete,
  children,
}: {
  isMastered: boolean
  onToggleMastered: () => void
  onDelete: () => void
  children: ReactNode
}) {
  const x = useMotionValue(0)
  const dragRef = useRef<Drag | null>(null)
  // 横に動かした指を離したときの click は、行を開かない
  const swipedRef = useRef(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const [isOpen, setOpen] = useState(false)
  const [isArmed, setArmed] = useState(false)
  // 戻っていく間に文言が入れ替わらないよう、指を置いた時点の状態で出す
  const [wasMastered, setWasMastered] = useState(isMastered)
  const leftOpacity = useTransform(x, (value) => (value > 0 ? 1 : 0))
  const rightOpacity = useTransform(x, (value) => (value < 0 ? 1 : 0))

  const settle = (to: number, velocity = 0) => {
    setOpen(to !== 0)
    if (prefersReducedMotion()) x.jump(to)
    else animate(x, to, { ...SPRING_ROW, velocity })
  }
  const settleRef = useRef(settle)
  settleRef.current = settle

  const closeRef = useRef(() => settleRef.current(0))
  useEffect(() => {
    const close = closeRef.current
    return () => {
      if (closeOpenRow === close) closeOpenRow = null
    }
  }, [])

  const remove = () => {
    haptic('medium')
    const width = containerRef.current?.offsetWidth ?? window.innerWidth
    if (prefersReducedMotion()) return onDelete()
    // 紙が左へ去ってから、下の行が詰まる
    void animate(x, -width, TRANSITION.leave).then(onDelete)
  }

  const handlePointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') return
    if (closeOpenRow && closeOpenRow !== closeRef.current) closeOpenRow()
    x.stop()
    swipedRef.current = false
    setWasMastered(isMastered)
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      base: x.get(),
      isHorizontal: false,
      isArmed: false,
    }
  }

  const handlePointerMove = (event: PointerEvent) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const deltaX = event.clientX - drag.x
    if (!drag.isHorizontal) {
      const deltaY = event.clientY - drag.y
      if (Math.abs(deltaX) < AXIS_SLOP && Math.abs(deltaY) < AXIS_SLOP) return
      if (Math.abs(deltaY) > Math.abs(deltaX)) {
        dragRef.current = null
        return
      }
      drag.isHorizontal = true
      swipedRef.current = true
      closeOpenRow = closeRef.current
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    const value = drag.base + deltaX
    x.set(value)
    const width = containerRef.current?.offsetWidth ?? window.innerWidth
    const armed = value > SWIPE.commit || value < -width * SWIPE.deleteRatio
    if (armed !== drag.isArmed) {
      drag.isArmed = armed
      setArmed(armed)
      haptic('light')
    }
  }

  const handlePointerEnd = (event: PointerEvent) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    if (!drag.isHorizontal) return
    // click はこのあとすぐ届く。届かなかったときに、次の操作まで打ち消さないようにする
    setTimeout(() => (swipedRef.current = false))
    setArmed(false)
    const value = x.get()
    const velocity = Math.max(-SWIPE.maxVelocity, Math.min(x.getVelocity(), SWIPE.maxVelocity))
    const isCanceled = event.type === 'pointercancel'
    const width = containerRef.current?.offsetWidth ?? window.innerWidth

    if (!isCanceled && value < -width * SWIPE.deleteRatio) return remove()
    if (!isCanceled && (value > SWIPE.commit || (velocity > SWIPE.openVelocity && value > AXIS_SLOP * 4))) {
      settle(0, velocity)
      onToggleMastered()
      return
    }
    const wasOpen = drag.base < 0
    const isClosing = velocity > SWIPE.closeVelocity
    const shouldOpen =
      !isCanceled &&
      !isClosing &&
      (velocity < -SWIPE.openVelocity || value < (wasOpen ? -SWIPE.reveal * 0.75 : -SWIPE.reveal / 2))
    settle(shouldOpen ? -SWIPE.reveal : 0, velocity)
  }

  const handleClickCapture = (event: MouseEvent) => {
    const isAction = (event.target as Element).closest('[data-swipe-action]')
    if (isAction) return
    // 開いている行に触れたら、開くのではなく閉じる
    if (swipedRef.current || x.get() !== 0) {
      event.preventDefault()
      event.stopPropagation()
      if (!swipedRef.current) settle(0)
    }
  }

  return (
    <div ref={containerRef} className="relative h-full overflow-hidden">
      {/* 右へ払うと現れる面。実行する位置を超えると濃くなる */}
      <motion.div
        aria-hidden="true"
        style={{ opacity: leftOpacity }}
        className={cn(
          'absolute inset-0 flex items-center gap-2 px-6 text-sm transition-colors',
          isArmed ? 'bg-success text-white' : 'bg-success-soft text-success',
        )}
      >
        {wasMastered ? <LuRotateCcw className="text-lg" /> : <LuCheck className="text-lg" />}
        {wasMastered ? '未習得に戻す' : '覚えた'}
      </motion.div>
      <motion.button
        type="button"
        data-swipe-action
        style={{ opacity: rightOpacity, width: '100%' }}
        onClick={remove}
        tabIndex={isOpen ? 0 : -1}
        aria-hidden={!isOpen}
        className={cn(
          'absolute inset-y-0 right-0 flex items-center justify-end pr-0 text-sm text-white transition-colors',
          isArmed ? 'bg-danger-strong' : 'bg-danger',
        )}
      >
        <span
          className="relative flex h-full flex-col items-center justify-center gap-1"
          style={{ width: SWIPE.reveal }}
        >
          <LuTrash2 aria-hidden className="text-lg" />
          削除
        </span>
        <HapticOverlay />
      </motion.button>
      <motion.div
        style={{ x }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onClickCapture={handleClickCapture}
        className="relative h-full touch-pan-y select-none bg-paper-raised [&_*]:touch-pan-y"
      >
        {children}
      </motion.div>
    </div>
  )
}
