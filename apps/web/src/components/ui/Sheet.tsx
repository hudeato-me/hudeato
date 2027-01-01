import { animate, motion, useMotionValue } from 'motion/react'
import {
  useEffect,
  useId,
  useRef,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { LuX } from 'react-icons/lu'
import { useIsDesktop } from '~/hooks/use-media-query'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { EASE_SHEET } from '~/lib/motion'
import { IconButton } from './IconButton'
import { ModalLayer } from './ModalLayer'

export interface SheetProps {
  open: boolean
  onClose: () => void
  title: string
  /** 見出しを画面に出さず、読み上げだけに使う */
  hideTitle?: boolean
  description?: ReactNode
  /** 下端に固定する操作 */
  footer?: ReactNode
  /** デスクトップのサイドパネルの幅 */
  width?: 'md' | 'lg'
  dismissible?: boolean
  returnFocusRef?: { current: HTMLElement | null }
  children: ReactNode
}

// これ以上引き下げるか、この速さで払ったら閉じる
const CLOSE_DISTANCE = 96
const CLOSE_VELOCITY = 0.5

/**
 * 下から出るボトムシート（スマホ。つまみか、一番上までスクロールした中身を下へ引くと閉じる）と、
 * 右から出るサイドパネル（デスクトップ）を、同じ使い方で出し分ける。
 */
export function Sheet(props: SheetProps) {
  const titleId = useId()
  const descriptionId = useId()
  const isDesktop = useIsDesktop()

  return (
    <ModalLayer
      open={props.open}
      onClose={props.onClose}
      dismissible={props.dismissible}
      labelledBy={titleId}
      describedBy={props.description ? descriptionId : undefined}
      returnFocusRef={props.returnFocusRef}
      className={isDesktop ? 'justify-end' : 'items-end justify-center'}
    >
      <SheetPanel {...props} isDesktop={isDesktop} titleId={titleId} descriptionId={descriptionId} />
    </ModalLayer>
  )
}

function SheetPanel({
  onClose,
  title,
  hideTitle = false,
  description,
  footer,
  width = 'md',
  dismissible = true,
  children,
  isDesktop,
  titleId,
  descriptionId,
}: SheetProps & { isDesktop: boolean; titleId: string; descriptionId: string }) {
  const contentRef = useRef<HTMLDivElement>(null)
  // 指で引き下げた量。開閉の動き（外側の要素）とは別の要素に持たせる
  const dragY = useMotionValue(0)
  const dragRef = useRef<{ startY: number; lastY: number; lastTime: number; velocity: number } | null>(
    null,
  )
  const canDrag = !isDesktop && dismissible

  const startDrag = (clientY: number) => {
    dragRef.current = { startY: clientY, lastY: clientY, lastTime: performance.now(), velocity: 0 }
  }

  const moveDrag = (clientY: number) => {
    const drag = dragRef.current
    if (!drag) return
    const now = performance.now()
    drag.velocity = (clientY - drag.lastY) / Math.max(now - drag.lastTime, 1)
    drag.lastY = clientY
    drag.lastTime = now
    dragY.set(Math.max(0, clientY - drag.startY))
  }

  const endDrag = () => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    const distance = dragY.get()
    if (distance > CLOSE_DISTANCE || (distance > 0 && drag.velocity > CLOSE_VELOCITY)) {
      haptic('light')
      onClose()
      return
    }
    animate(dragY, 0, { type: 'spring', stiffness: 500, damping: 40 })
  }

  const handlersRef = useRef({ startDrag, moveDrag, endDrag })
  handlersRef.current = { startDrag, moveDrag, endDrag }

  // 中身が一番上にあるときの下スワイプ。スクロールを止めるには passive でない登録が要る
  useEffect(() => {
    const element = contentRef.current
    if (!element || !canDrag) return
    let touchStartY: number | null = null

    const handleTouchStart = (event: TouchEvent) => {
      const isTyping = (event.target as Element).closest('input, textarea, select')
      touchStartY = element.scrollTop <= 0 && !isTyping ? event.touches[0].clientY : null
    }
    const handleTouchMove = (event: TouchEvent) => {
      if (touchStartY === null) return
      const clientY = event.touches[0].clientY
      if (!dragRef.current) {
        if (element.scrollTop > 0 || clientY - touchStartY <= 4) return
        handlersRef.current.startDrag(clientY)
      }
      event.preventDefault()
      handlersRef.current.moveDrag(clientY)
    }
    const handleTouchEnd = () => {
      touchStartY = null
      handlersRef.current.endDrag()
    }

    element.addEventListener('touchstart', handleTouchStart, { passive: true })
    element.addEventListener('touchmove', handleTouchMove, { passive: false })
    element.addEventListener('touchend', handleTouchEnd)
    element.addEventListener('touchcancel', handleTouchEnd)
    return () => {
      element.removeEventListener('touchstart', handleTouchStart)
      element.removeEventListener('touchmove', handleTouchMove)
      element.removeEventListener('touchend', handleTouchEnd)
      element.removeEventListener('touchcancel', handleTouchEnd)
    }
  }, [canDrag])

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // ボタンから始まった操作でキャプチャすると、click が届かなくなる
    if (!canDrag || (event.target as Element).closest('button, a, input, textarea, select')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    startDrag(event.clientY)
  }

  const offscreen = isDesktop ? { x: '100%', y: 0 } : { x: 0, y: '100%' }

  return (
    <motion.div
      variants={{ open: { x: 0, y: 0 }, closed: offscreen }}
      transition={{ duration: 0.3, ease: EASE_SHEET }}
      className={cn(
        'relative flex max-h-full min-h-0 w-full flex-col',
        isDesktop
          ? cn('h-full', width === 'lg' ? 'max-w-[600px]' : 'max-w-[440px]')
          : 'max-h-[calc(100%_-_max(2.5rem,env(safe-area-inset-top)))] max-w-[560px]',
      )}
    >
      <motion.div
        style={{ y: dragY }}
        className={cn(
          'flex min-h-0 flex-col bg-paper-raised shadow-overlay',
          isDesktop ? 'h-full border-l border-line' : 'rounded-t-sheet',
          // 引き下げている間に下端のすき間が見えないよう、下へ面を伸ばす
          !isDesktop &&
            'after:absolute after:inset-x-0 after:top-full after:h-24 after:bg-paper-raised',
        )}
      >
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={(event) => moveDrag(event.clientY)}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className={cn('shrink-0', canDrag && 'cursor-grab touch-none')}
        >
          {!isDesktop && (
            <div aria-hidden="true" className="flex justify-center pt-2.5">
              <span className="h-1 w-10 rounded-full bg-line-strong" />
            </div>
          )}
          <div
            className={cn(
              'flex items-center gap-3 px-6',
              hideTitle ? 'sr-only' : isDesktop ? 'min-h-16 pt-2' : 'min-h-14',
            )}
          >
            <h2 id={titleId} className="min-w-0 flex-1 text-[17px] font-medium">
              {title}
            </h2>
            {!hideTitle && dismissible && (
              <IconButton label="閉じる" icon={<LuX />} onClick={onClose} className="-mr-3" />
            )}
          </div>
          {description && (
            <p id={descriptionId} className="px-6 pb-2 text-sm leading-relaxed text-ink-muted">
              {description}
            </p>
          )}
        </div>
        <div
          ref={contentRef}
          className={cn(
            'min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-2',
            footer ? 'pb-4' : 'pb-[max(1.5rem,env(safe-area-inset-bottom))]',
          )}
        >
          {children}
        </div>
        {footer && (
          <div className="shrink-0 border-t border-line px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
            {footer}
          </div>
        )}
      </motion.div>
    </motion.div>
  )
}
