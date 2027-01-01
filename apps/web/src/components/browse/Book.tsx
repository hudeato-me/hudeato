import { animate, motion, useMotionValueEvent, useTransform, type MotionValue } from 'motion/react'
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { grab, positionWhileDragging, settleTarget, type Grab } from '~/lib/browse/turn'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { chromeTransition, prefersReducedMotion, SPRING_SURFACE, useReducedMotion, TRANSITION } from '~/lib/motion'

export type PageSide = 'left' | 'right' | 'single'

export interface BookHandle {
  /** step 枚めくる。instant はキーボードなど、待たせたくない操作 */
  turn: (step: number, instant?: boolean) => void
  goTo: (index: number) => void
}

// 横に動き出したとみなすまでの遊び(px)
const AXIS_SLOP = 8
// 描いておく紙の範囲。めくる先が透けて見えないように前後を持つ
const AROUND = 2
// マウスは紙の外側の帯だけでめくる（本文の選択を邪魔しない）
const MOUSE_EDGE = 0.18
// 影の濃さの上限
const SHADE = 0.22

interface Drag {
  pointerId: number
  x: number
  y: number
  grab: Grab | null
  position: number
  heading: number | undefined
  lastX: number
  lastAt: number
  velocity: number
}

/**
 * 本。紙は指に付いてめくれ、途中で掴み直せる。
 * spread は見開き（左右2ページ）、それ以外は1ページずつ
 */
export function Book({
  position,
  count,
  spread,
  onIndexChange,
  renderPage,
  ref,
}: {
  /** いまの位置（小数）。呼び出し側が持つ */
  position: MotionValue<number>
  count: number
  spread: boolean
  /** いちばん大きく見えているページが変わった */
  onIndexChange: (index: number) => void
  renderPage: (index: number, side: PageSide) => ReactNode
  ref?: Ref<BookHandle>
}) {
  const reducedMotion = useReducedMotion()
  const containerRef = useRef<HTMLDivElement>(null)
  const [base, setBase] = useState(() => Math.floor(position.get()))
  const [index, setIndex] = useState(() => Math.round(position.get()))
  const targetRef = useRef(Math.round(position.get()))
  const dragRef = useRef<Drag | null>(null)
  const draggedRef = useRef(false)

  const onIndexChangeRef = useRef(onIndexChange)
  onIndexChangeRef.current = onIndexChange
  useMotionValueEvent(position, 'change', (value) => {
    setBase(Math.floor(value + 1e-6))
    const nearest = Math.min(Math.max(Math.round(value), 0), count - 1)
    setIndex(nearest)
  })
  useEffect(() => onIndexChangeRef.current(index), [index])

  // 言葉が減って、末尾を超えたら戻す
  useLayoutEffect(() => {
    if (position.get() > count - 1) {
      targetRef.current = count - 1
      position.jump(count - 1)
    }
  }, [count, position])

  const settle = useCallback(
    (target: number, velocity?: number, instant = false) => {
      targetRef.current = target
      if (prefersReducedMotion()) {
        position.jump(target)
        return
      }
      animate(
        position,
        target,
        instant ? chromeTransition(SPRING_SURFACE) : { ...SPRING_SURFACE, velocity: velocity ?? position.getVelocity() },
      )
    },
    [position],
  )

  const goTo = useCallback(
    (to: number, instant = false) => {
      const target = Math.min(Math.max(to, 0), count - 1)
      // 離れた先へは、直前まで移ってから1枚だけめくる
      if (Math.abs(target - position.get()) > 1.5) {
        position.jump(target > position.get() ? target - 1 : target + 1)
      }
      settle(target, undefined, instant)
    },
    [count, position, settle],
  )

  useImperativeHandle(
    ref,
    () => ({
      goTo: (to) => goTo(to),
      turn: (step, instant) => {
        // 続けて押した分は、行き先に積む
        const from = position.isAnimating() ? targetRef.current : Math.round(position.get())
        goTo(from + step, instant)
      },
    }),
    [goTo, position],
  )

  const pageWidth = () => (containerRef.current?.offsetWidth ?? 1) / (spread ? 2 : 1)
  const maxAngle = spread ? Math.PI : Math.PI / 2

  const handlePointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return
    if (event.pointerType === 'mouse') {
      if ((event.target as Element).closest('button, a, input')) return
      const bounds = event.currentTarget.getBoundingClientRect()
      const edge = bounds.width * (spread ? MOUSE_EDGE / 2 : MOUSE_EDGE)
      if (event.clientX > bounds.left + edge && event.clientX < bounds.right - edge) return
      event.preventDefault()
    }
    // めくれている途中で掴めるように止める
    const heading = position.isAnimating() ? targetRef.current : undefined
    position.stop()
    draggedRef.current = false
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      grab: null,
      position: position.get(),
      heading,
      lastX: event.clientX,
      lastAt: event.timeStamp,
      velocity: 0,
    }
  }

  const handlePointerMove = (event: PointerEvent) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dragged = drag.x - event.clientX
    if (!drag.grab) {
      const deltaY = event.clientY - drag.y
      if (Math.abs(dragged) < AXIS_SLOP && Math.abs(deltaY) < AXIS_SLOP) return
      // 縦に動き出した指は、本文のスクロールに任せる
      if (Math.abs(deltaY) > Math.abs(dragged)) {
        dragRef.current = null
        settle(Math.round(position.get()))
        return
      }
      drag.grab = grab(drag.position, dragged > 0, count, drag.heading)
      // 遊びの分だけ起点をずらし、紙が跳ねないようにする
      drag.x -= Math.sign(dragged) * AXIS_SLOP
      draggedRef.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    const elapsed = event.timeStamp - drag.lastAt
    if (elapsed > 0) drag.velocity = ((drag.lastX - event.clientX) / elapsed) * 1000
    drag.lastX = event.clientX
    drag.lastAt = event.timeStamp
    const next = positionWhileDragging(drag.grab, drag.x - event.clientX, { width: pageWidth(), maxAngle })
    if (prefersReducedMotion()) drag.position = next
    else position.set(next)
  }

  const handlePointerEnd = (event: PointerEvent) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    // click はこのあとすぐ届く。届かなかったときに、次の操作まで打ち消さないようにする
    setTimeout(() => (draggedRef.current = false))
    if (!drag.grab) {
      // 掴んだだけで離したら、めくれかけは元の行き先へ
      if (position.get() % 1 !== 0) settle(targetRef.current)
      return
    }
    const current = prefersReducedMotion() ? drag.position : position.get()
    // 指を止めてから離したときは、勢いを持ち越さない
    const velocity = event.timeStamp - drag.lastAt > 80 ? 0 : drag.velocity
    const target =
      event.type === 'pointercancel'
        ? Math.round(drag.grab.from)
        : settleTarget(drag.grab, current, velocity, count)
    if (target !== Math.round(drag.grab.from)) haptic('light')
    settle(target)
  }

  // 指を動かしたあとの click は、ボタンに届けない
  const handleClickCapture = (event: MouseEvent) => {
    if (!draggedRef.current) return
    draggedRef.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  const sheets: number[] = []
  for (let i = Math.max(-1, base - AROUND); i <= Math.min(count - 1, base + AROUND); i++) sheets.push(i)

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onClickCapture={handleClickCapture}
      // 本文のスクロール枠の中で始めた横の動きも、ブラウザに取られないようにする
      className="relative h-full w-full touch-pan-y [perspective:2400px] [&_*]:touch-pan-y"
    >
      {reducedMotion ? (
        // 動きを減らすときは、めくらずに短く切り替える
        <motion.div
          key={index}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: TRANSITION.fade }}
          className="absolute inset-0 flex"
        >
          {spread ? (
            <>
              <Face side="left" className="relative w-1/2 rounded-l-card">
                {renderPage(index, 'left')}
              </Face>
              <Face side="right" className="relative w-1/2 rounded-r-card">
                {renderPage(index, 'right')}
              </Face>
            </>
          ) : (
            <Face side="single" className="relative w-full rounded-card">
              {renderPage(index, 'single')}
            </Face>
          )}
        </motion.div>
      ) : (
        <>
          {/* 最後の紙の下（めくり切らないので、端を引いたときだけ見える） */}
          <div
            aria-hidden="true"
            className={cn(
              'absolute inset-y-0 right-0 rounded-r-card bg-paper-sunken',
              spread ? 'w-1/2' : 'w-full rounded-card',
            )}
          />
          {sheets.map((sheet) => (
            <Sheet
              key={sheet}
              sheet={sheet}
              count={count}
              spread={spread}
              position={position}
              isFrontCurrent={sheet === index}
              isBackCurrent={spread && sheet === index - 1}
              renderPage={renderPage}
            />
          ))}
        </>
      )}
    </div>
  )
}

function Face({
  side,
  className,
  children,
}: {
  side: PageSide
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'h-full overflow-hidden border border-line bg-paper-raised',
        side === 'left' && 'border-r-0',
        className,
      )}
    >
      {children}
      {/* 綴じ目の陰 */}
      {side !== 'single' && (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-y-0 w-10 from-ink/8 to-transparent',
            side === 'left' ? 'right-0 bg-linear-to-l' : 'left-0 bg-linear-to-r',
          )}
        />
      )}
    </div>
  )
}

/** 紙1枚。表は sheet 番目の言葉、裏は見開きなら次の言葉の左ページ */
function Sheet({
  sheet,
  count,
  spread,
  position,
  isFrontCurrent,
  isBackCurrent,
  renderPage,
}: {
  sheet: number
  count: number
  spread: boolean
  position: MotionValue<number>
  isFrontCurrent: boolean
  isBackCurrent: boolean
  renderPage: (index: number, side: PageSide) => ReactNode
}) {
  const maxDegrees = spread ? 180 : 90
  const progress = useTransform(position, (value) => Math.min(1, Math.max(0, value - sheet)))
  const rotateY = useTransform(progress, (t) => -maxDegrees * t)
  // めくっている紙がいちばん上。止まっている紙は、右は手前の言葉が、左は後の言葉が上
  const zIndex = useTransform(progress, (t) =>
    t > 0 && t < 1 ? count * 3 : t === 0 ? count - sheet : count + sheet + 2,
  )
  const shade = useTransform(progress, (t) => Math.sin((t * maxDegrees * Math.PI) / 180) * SHADE)
  const willChange = useTransform(progress, (t) => (t === 0 || t === 1 ? 'auto' : 'transform'))
  // 1ページ表示では、めくり切った紙は左へ去った扱いにする
  // ばねの終わり際に、真横を向いた紙の縁が残らないようにする
  const visibility = useTransform(progress, (t) => (!spread && t > 0.97 ? 'hidden' : 'visible'))

  return (
    <motion.div
      style={{ rotateY, zIndex, willChange, visibility }}
      className={cn(
        'pointer-events-none absolute inset-y-0 origin-left [transform-style:preserve-3d]',
        spread ? 'left-1/2 w-1/2' : 'left-0 w-full',
      )}
    >
      {sheet >= 0 && (
        <div
          inert={!isFrontCurrent}
          className={cn('absolute inset-0 [backface-visibility:hidden]', isFrontCurrent && 'pointer-events-auto')}
        >
          <Face side={spread ? 'right' : 'single'} className={spread ? 'rounded-r-card' : 'rounded-card'}>
            {renderPage(sheet, spread ? 'right' : 'single')}
          </Face>
          <motion.div
            aria-hidden="true"
            style={{ opacity: shade }}
            className="pointer-events-none absolute inset-0 bg-linear-to-r from-ink via-ink/40 to-transparent"
          />
        </div>
      )}
      <div
        inert={!isBackCurrent}
        className={cn(
          'absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]',
          isBackCurrent && 'pointer-events-auto',
        )}
      >
        {spread ? (
          <Face side="left" className="rounded-l-card">
            {sheet + 1 < count ? renderPage(sheet + 1, 'left') : null}
          </Face>
        ) : (
          <div className="h-full rounded-card border border-line bg-paper-raised" />
        )}
        <motion.div
          aria-hidden="true"
          style={{ opacity: shade }}
          className="pointer-events-none absolute inset-0 bg-linear-to-l from-ink via-ink/40 to-transparent"
        />
      </div>
    </motion.div>
  )
}
