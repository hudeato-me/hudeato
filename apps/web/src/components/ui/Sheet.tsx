import { animate, motion, useMotionValue, usePresence, useTransform } from 'motion/react'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { LuX } from 'react-icons/lu'
import { useIsDesktop } from '~/hooks/use-media-query'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import {
  DISMISS,
  isKeyboardInput,
  prefersReducedMotion,
  SPRING_SURFACE,
  TRANSITION,
} from '~/lib/motion'
import { IconButton } from './IconButton'
import { ModalLayer, useModalInstant } from './ModalLayer'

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
  /** URL で開閉するときは false。「戻る」は URL の側が受け持つ */
  historyManaged?: boolean
  /** false なら背面を暗くしない */
  dim?: boolean
  /** スマホで、開ける限りの高さに固定する（中身が書き足されても面の高さを変えない） */
  tall?: boolean
  children: ReactNode
}

// 引き下げる向きと逆に引いたときは、この割合だけ付いてくる
const RUBBER_BAND = 0.06

/**
 * 下から出るボトムシート（スマホ。つまみか、一番上までスクロールした中身を下へ引くと閉じる）と、
 * 右から出るサイドパネル（デスクトップ）を、同じ使い方で出し分ける。
 * 開閉と指の追従は1つの値を動かすので、途中で掴み直せる。
 */
export function Sheet(props: SheetProps) {
  const titleId = useId()
  const descriptionId = useId()
  const isDesktop = useIsDesktop()
  // 面の見えている割合。背景の濃さをこれに合わせる
  const shown = useMotionValue(0)

  return (
    <ModalLayer
      open={props.open}
      onClose={props.onClose}
      dismissible={props.dismissible}
      labelledBy={titleId}
      describedBy={props.description ? descriptionId : undefined}
      returnFocusRef={props.returnFocusRef}
      historyManaged={props.historyManaged}
      dim={props.dim}
      backdropOpacity={shown}
      className={isDesktop ? 'justify-end' : 'items-end justify-center'}
    >
      <SheetPanel
        {...props}
        isDesktop={isDesktop}
        shown={shown}
        titleId={titleId}
        descriptionId={descriptionId}
      />
    </ModalLayer>
  )
}

type SheetPanelProps = SheetProps & {
  isDesktop: boolean
  shown: ReturnType<typeof useMotionValue<number>>
  titleId: string
  descriptionId: string
}

function SheetPanel({
  onClose,
  title,
  hideTitle = false,
  description,
  footer,
  width = 'md',
  dismissible = true,
  tall = false,
  children,
  isDesktop,
  shown,
  titleId,
  descriptionId,
}: SheetPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const [isPresent, safeToRemove] = usePresence()
  const openedInstantly = useModalInstant()
  // 閉じる位置からのずれ(px)。開閉も指の追従もこの1つを動かす
  const offset = useMotionValue(typeof window === 'undefined' ? 0 : window.innerHeight)
  const sizeRef = useRef(0)
  const opacity = useTransform(() => (prefersReducedMotion() ? shown.get() : 1))
  const hasEnteredRef = useRef(false)
  const dragRef = useRef<{ start: number; base: number } | null>(null)
  const releaseVelocityRef = useRef(0)
  const isPresentRef = useRef(isPresent)
  isPresentRef.current = isPresent
  const canDrag = !isDesktop && dismissible

  // 開いたまま高さを固定するときは、一度だけ滑らかに伸ばす
  const heightRef = useRef(0)
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const observer = new ResizeObserver(() => (heightRef.current = panel.offsetHeight))
    observer.observe(panel)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const panel = panelRef.current
    // 大きさの知らせは描画のあとに届くので、ここではまだ伸びる前の高さが読める
    const previous = heightRef.current
    if (!panel || !tall || isDesktop || !hasEnteredRef.current || !previous) return
    const grown = panel.offsetHeight - previous
    if (grown <= 0 || prefersReducedMotion()) return
    sizeRef.current = panel.offsetHeight
    offset.jump(offset.get() + grown)
    const controls = animate(offset, 0, SPRING_SURFACE)
    return () => controls.stop()
    // 高さを固定した瞬間だけ動かす
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tall])

  useEffect(
    () =>
      offset.on('change', (value) => {
        if (sizeRef.current > 0) shown.set(1 - Math.min(Math.max(value / sizeRef.current, 0), 1))
      }),
    [offset, shown],
  )

  // 大きさを測るのは dialog が開いたあと（親の layout effect より後）
  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const size = isDesktop ? panel.offsetWidth : panel.offsetHeight
    sizeRef.current = size
    const target = isPresent ? 0 : size
    const instant = isPresent ? openedInstantly && !hasEnteredRef.current : isKeyboardInput()
    if (!hasEnteredRef.current) {
      hasEnteredRef.current = true
      offset.jump(size)
      shown.jump(0)
    }
    const done = () => {
      if (!isPresentRef.current) safeToRemove?.()
    }
    if (instant) {
      offset.jump(target)
      shown.set(isPresent ? 1 : 0)
      done()
      return
    }
    if (prefersReducedMotion()) {
      // 移動せず、濃さだけを切り替える
      offset.jump(0)
      const fade = animate(shown, isPresent ? 1 : 0, TRANSITION.fade)
      void fade.then(done)
      return () => fade.stop()
    }
    const controls = animate(offset, target, {
      ...SPRING_SURFACE,
      velocity: releaseVelocityRef.current,
      // 画面の外では 1px 未満の揺れを待たない
      restDelta: 1,
      restSpeed: 20,
    })
    releaseVelocityRef.current = 0
    void controls.then(done)
    return () => controls.stop()
    // 開く・閉じるの切り替わりだけで動かす（途中の再描画で動き直さない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPresent])

  const startDrag = (clientY: number) => {
    offset.stop()
    dragRef.current = { start: clientY, base: offset.get() }
    document.documentElement.style.userSelect = 'none'
  }

  const moveDrag = (clientY: number) => {
    const drag = dragRef.current
    if (!drag) return
    const raw = drag.base + clientY - drag.start
    offset.set(raw >= 0 ? raw : raw * RUBBER_BAND)
  }

  const endDrag = () => {
    if (!dragRef.current) return
    dragRef.current = null
    document.documentElement.style.userSelect = ''
    const distance = offset.get()
    const velocity = offset.getVelocity()
    const isThrown = velocity > DISMISS.velocity && distance > 0
    const settle = () => animate(offset, 0, { ...SPRING_SURFACE, velocity })
    if (distance > DISMISS.distance || isThrown) {
      releaseVelocityRef.current = velocity
      haptic('light')
      onClose()
      // 呼び出し側が閉じなかったら元の位置へ戻す
      setTimeout(() => {
        if (isPresentRef.current && !dragRef.current) settle()
      }, 0)
      return
    }
    settle()
  }

  const handlersRef = useRef({ startDrag, moveDrag, endDrag })
  handlersRef.current = { startDrag, moveDrag, endDrag }

  // 中身が一番上にあるときの下スワイプ。スクロールを止めるには passive でない登録が要る
  useEffect(() => {
    const element = contentRef.current
    if (!element || !canDrag) return
    let touchStartY: number | null = null

    const handleTouchStart = (event: TouchEvent) => {
      // 入力欄と、中で別に繰れる領域からは引き下げない
      const isTyping = (event.target as Element).closest('input, textarea, select, [data-sheet-nodrag]')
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

  return (
    <motion.div
      ref={panelRef}
      // 手前の面の範囲を知る必要がある部品（紙片の着地先選び）が使う
      data-sheet-panel=""
      style={isDesktop ? { x: offset, opacity } : { y: offset, opacity }}
      className={cn(
        'relative flex max-h-full min-h-0 w-full flex-col bg-paper-raised shadow-overlay',
        isDesktop
          ? cn('h-full border-l border-line', width === 'lg' ? 'max-w-[600px]' : 'max-w-[440px]')
          : 'max-h-[calc(100%_-_max(2.5rem,env(safe-area-inset-top)))] max-w-[560px] rounded-t-sheet',
        !isDesktop && tall && 'h-[calc(100%_-_max(2.5rem,env(safe-area-inset-top)))]',
        // 引き下げと逆に引いても下端にすき間が出ないよう、下へ面を伸ばす
        !isDesktop && 'after:absolute after:inset-x-0 after:top-full after:h-24 after:bg-paper-raised',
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
  )
}
