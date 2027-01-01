import { animate, motion, useMotionValue, useTransform, type MotionValue } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react'
import { LuCheck, LuRotateCcw } from 'react-icons/lu'
import { PaperCard } from '~/components/motion/PaperCard'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { prefersReducedMotion, SPRING_PAPER, SPRING_SURFACE, SPRING_UI, TRANSITION } from '~/lib/motion'
import { committedSide, dragProgress, resistLift, tiltFor, type Side } from './swipe'

export type CardRole = 'under' | 'top' | 'leaving'

// 下の紙は一回り小さく、少し下にのぞく
const UNDER_SCALE = 0.05
const UNDER_OFFSET = 26
// これより動いたら、めくる(タップ)ではなく引いている
const DRAG_SLOP = 6
// 上の紙をこの割合まで引いたら、下の紙の文字は出きる
const UNDER_CONTENT_SHOWN_AT = 0.3
// 飛んでいく紙。画面の外では小さな揺れを待たない
const FLING = { ...SPRING_SURFACE, restDelta: 2, restSpeed: 40 }

// 画面の幅は、読むとその場でレイアウトを計算させる。送る操作の中で待たせないよう、先に読んで持っておく
let viewportWidth = 0
function watchViewportWidth() {
    if (viewportWidth) return
    const read = () => {
        viewportWidth = window.innerWidth
    }
    read()
    window.addEventListener('resize', read)
}
const offscreen = (side: Side) => {
    watchViewportWidth()
    return side * (viewportWidth / 2 + 360)
}

/**
 * めくる紙1枚。指に1:1で付いてきて、離した速さのまま飛んでいく。
 * 下にある間は、上の紙を引いた量だけせり上がる。飛んでいる途中でも呼び戻せる。
 */
export function SwipeCard({
    role,
    zIndex,
    pull,
    fling,
    returnFrom,
    flipped,
    front,
    back,
    onFlip,
    onCommit,
    onExited,
}: {
    role: CardRole
    zIndex: number
    /** 上の紙を引いている量（-1〜1）。上の紙が書き、下の紙が読む */
    pull: MotionValue<number>
    /** 送り出すとき。飛ぶ向きと、離した速さ */
    fling?: { side: Side; velocity: number }
    /** 戻ってきた紙。飛んでいった側から現れる */
    returnFrom?: Side
    flipped: boolean
    front: ReactNode
    back: ReactNode
    onFlip: () => void
    onCommit: (side: Side, velocity: number) => void
    onExited: () => void
}) {
    const x = useMotionValue(returnFrom && !prefersReducedMotion() ? offscreen(returnFrom) : 0)
    const y = useMotionValue(0)
    const rise = useMotionValue(role === 'under' ? 0 : 1)
    const opacity = useMotionValue(returnFrom && prefersReducedMotion() ? 0 : 1)
    const gripRef = useRef<1 | -1>(1)
    const originRef = useRef('50% 100%')
    const dragRef = useRef<{ pointerId: number; x: number; y: number; baseX: number; baseY: number; moved: boolean } | null>(
        null,
    )
    const wasDraggedRef = useRef(false)
    const elementRef = useRef<HTMLDivElement>(null)

    const rotate = useTransform(x, (value) => (prefersReducedMotion() ? 0 : tiltFor(value, gripRef.current)))
    const scale = useTransform(rise, (value) => 1 - UNDER_SCALE * (1 - value))
    const translateY = useTransform(() => y.get() + UNDER_OFFSET * (1 - rise.get()))
    // 下の紙は白いまま待つ。裏返している上の紙の脇から、次の言葉が読めないように
    const contentOpacity = useTransform(rise, [0, UNDER_CONTENT_SHOWN_AT], [0, 1])
    // 戻ってきた紙はばねで少し行き過ぎる。そのとき反対側の判子が押されないようにする
    const mutedSideRef = useRef<Side | null>(returnFrom ? (returnFrom === 1 ? -1 : 1) : null)
    const stampOpacity = (side: Side, value: number) =>
        mutedSideRef.current === side ? 0 : Math.min(Math.max((value * side - 20) / 70, 0), 1)
    const knownOpacity = useTransform(x, (value) => stampOpacity(1, value))
    const againOpacity = useTransform(x, (value) => stampOpacity(-1, value))

    // 下の紙は引いた量に付いていき、上に出たらそのまませり上がりきる。
    // 紙を送ると親が引いた量を 0 に戻すので、その前に購読を外す（次の紙の文字が一度消えないように）
    useLayoutEffect(() => {
        const settle = prefersReducedMotion() ? TRANSITION.instant : SPRING_UI
        if (role !== 'under') {
            const controls = animate(rise, 1, settle)
            return () => controls.stop()
        }
        // 戻ってきた紙に場所を譲るときは、いまの高さから沈む
        const controls = animate(rise, Math.abs(pull.get()), settle)
        const unsubscribe = pull.on('change', (value) => {
            controls.stop()
            rise.set(Math.abs(value))
        })
        return () => {
            controls.stop()
            unsubscribe()
        }
    }, [role, pull, rise])

    // 最初の紙を置いたときに読んでおく
    useEffect(watchViewportWidth, [])

    useEffect(() => {
        if (role !== 'top') return
        return x.on('change', (value) => pull.set(Math.sign(value) * dragProgress(value)))
    }, [role, x, pull])

    // 役が変わったときの動き。送り出すか、元の場所へ戻す
    useEffect(() => {
        const isReduced = prefersReducedMotion()
        if (role === 'leaving' && fling) {
            dragRef.current = null
            mutedSideRef.current = null
            const controls = isReduced
                ? animate(opacity, 0, TRANSITION.fade)
                : animate(x, offscreen(fling.side), { ...FLING, velocity: fling.velocity })
            void controls.then(onExited)
            return () => controls.stop()
        }
        if (role !== 'top') return
        const controls = [
            animate(x, 0, isReduced ? TRANSITION.instant : SPRING_PAPER),
            animate(y, 0, isReduced ? TRANSITION.instant : SPRING_PAPER),
            animate(opacity, 1, TRANSITION.fade),
        ]
        return () => controls.forEach((control) => control.stop())
        // 役の切り替わりだけで動かす（途中の再描画で飛び直さない）
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [role, fling?.side])

    const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
        wasDraggedRef.current = false
        if (role !== 'top' || !event.isPrimary || event.button !== 0) return
        if ((event.target as Element).closest('button')) return
        mutedSideRef.current = null
        x.stop()
        y.stop()
        // つかんだ所を軸に回す。傾いている途中で軸を移すと跳ぶので、そのときは変えない
        const element = elementRef.current
        if (element && Math.abs(x.get()) < 1) {
            const box = element.getBoundingClientRect()
            const localY = event.clientY - box.top
            originRef.current = `${event.clientX - box.left}px ${localY}px`
            element.style.transformOrigin = originRef.current
            gripRef.current = localY < box.height / 2 ? 1 : -1
        }
        dragRef.current = {
            pointerId: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            baseX: x.get(),
            baseY: y.get(),
            moved: false,
        }
    }

    const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current
        if (drag?.pointerId !== event.pointerId) return
        const dx = event.clientX - drag.x
        const dy = event.clientY - drag.y
        if (!drag.moved) {
            if (Math.hypot(dx, dy) < DRAG_SLOP) return
            drag.moved = true
            wasDraggedRef.current = true
            event.currentTarget.setPointerCapture(event.pointerId)
        }
        x.set(drag.baseX + dx)
        y.set(resistLift(drag.baseY + dy))
    }

    const release = (event: PointerEvent<HTMLDivElement>, isCancelled: boolean) => {
        const drag = dragRef.current
        if (drag?.pointerId !== event.pointerId) return
        dragRef.current = null
        if (!drag.moved) return
        const velocity = x.getVelocity()
        const side = isCancelled ? null : committedSide(x.get(), velocity)
        if (side) {
            onCommit(side, velocity)
            return
        }
        animate(x, 0, { ...SPRING_PAPER, velocity })
        animate(y, 0, SPRING_PAPER)
    }

    return (
        <motion.div
            ref={elementRef}
            inert={role !== 'top'}
            data-card={role}
            style={{ x, y: translateY, rotate, scale, opacity, zIndex }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(event) => release(event, false)}
            onPointerCancel={(event) => release(event, true)}
            onClick={(event) => {
                if (wasDraggedRef.current || (event.target as Element).closest('button')) return
                haptic('light')
                onFlip()
            }}
            className={cn(
                'absolute inset-0 touch-none select-none [-webkit-touch-callout:none]',
                role === 'top' && 'cursor-grab active:cursor-grabbing',
            )}
        >
            <PaperCard
                flipped={flipped}
                back={back}
                thickness={role === 'under' ? 0 : 1}
                className="h-full grid-rows-[minmax(0,1fr)]"
                faceClassName="h-full min-h-0 overflow-hidden"
            >
                <motion.div style={{ opacity: contentOpacity }} className="h-full min-h-0">
                    {front}
                </motion.div>
            </PaperCard>
            <Stamp opacity={knownOpacity} className="left-5 -rotate-6 border-success text-success">
                <LuCheck aria-hidden className="size-6" />
                覚えた
            </Stamp>
            <Stamp opacity={againOpacity} className="right-5 rotate-6 border-danger text-danger">
                <LuRotateCcw aria-hidden className="size-6" />
                まだ
            </Stamp>
        </motion.div>
    )
}

// 引いている向きの意味を、色だけでなく言葉と形で紙の上に押す
function Stamp({
    opacity,
    className,
    children,
}: {
    opacity: MotionValue<number>
    className: string
    children: ReactNode
}) {
    return (
        <motion.div
            aria-hidden="true"
            style={{ opacity }}
            className={cn(
                'pointer-events-none absolute top-16 flex items-center gap-2 rounded-control border-2 bg-paper-raised px-4 py-2 text-xl font-medium',
                className,
            )}
        >
            {children}
        </motion.div>
    )
}
