import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react'
import { cn } from '~/lib/cn'
import { prefersReducedMotion, SPRING_SURFACE, TRANSITION } from '~/lib/motion'

export interface PaperCardProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** 表 */
  children: ReactNode
  /** 裏。渡すと裏返せる */
  back?: ReactNode
  flipped?: boolean
  /** 下に重なって見える紙の枚数（厚み） */
  thickness?: 0 | 1 | 2
  /** 動かさずに裏返す */
  instant?: boolean
  /** 紙の面の指定（余白・高さなど） */
  faceClassName?: string
}

const THICKNESS = {
  0: 'shadow-paper',
  1: 'shadow-[0_1px_0_#fff,0_2px_0_#e3dfd5,0_6px_16px_rgb(29_28_26_/_0.07)]',
  2: 'shadow-[0_1px_0_#fff,0_2px_0_#e3dfd5,0_4px_0_#fbfaf6,0_5px_0_#e3dfd5,0_10px_24px_rgb(29_28_26_/_0.08)]',
}

// 裏返しの途中で紙にかかる陰の、いちばん濃い端の濃さ。光は手前の辺から当たり、奥へ回る辺ほど陰る
const FLIP_SHADE = 0.08
const PERSPECTIVE = 1200

/**
 * 紙の質感と厚みを持つ面。裏返しは遠近と陰影つきで、途中で戻せる。
 * 見えていない面は操作も読み上げもできない。
 */
export function PaperCard({
  children,
  back,
  flipped = false,
  thickness = 1,
  instant = false,
  faceClassName,
  className,
  ...props
}: PaperCardProps) {
  const angle = useMotionValue(flipped ? 180 : 0)
  // 真横を向くほど陰る
  const shade = useTransform(angle, (value) => Math.abs(Math.sin((value * Math.PI) / 180)) * FLIP_SHADE)
  const frontOpacity = useTransform(angle, (value) => (value < 90 ? 1 : 0))
  const backOpacity = useTransform(angle, (value) => (value < 90 ? 0 : 1))
  const isFirstRef = useRef(true)
  const isReducedRef = useRef(false)

  useEffect(() => {
    const target = flipped ? 180 : 0
    if (isFirstRef.current) {
      isFirstRef.current = false
      return
    }
    isReducedRef.current = prefersReducedMotion()
    if (instant) {
      angle.jump(target)
      return
    }
    // 動きを減らす設定では回さず、濃さで入れ替える
    const controls = animate(angle, target, isReducedRef.current ? TRANSITION.fade : SPRING_SURFACE)
    return () => controls.stop()
  }, [flipped, instant, angle])

  const rotate = useTransform(angle, (value) => (isReducedRef.current ? 0 : value))
  const backRotate = useTransform(angle, (value) => (isReducedRef.current ? 0 : value - 180))

  // shadeTo は陰が濃くなる向き（その面で奥へ回る側）
  const face = (content: ReactNode, isShown: boolean, style: Record<string, unknown>, shadeTo: string) => (
    <motion.div
      inert={!isShown}
      style={{ ...style, transformPerspective: PERSPECTIVE }}
      className={cn(
        'paper-grain relative col-start-1 row-start-1 min-w-0 rounded-card border border-line bg-paper-raised backface-hidden',
        THICKNESS[thickness],
        faceClassName,
      )}
    >
      {content}
      <motion.span
        aria-hidden="true"
        style={{ opacity: shade, backgroundImage: `linear-gradient(to ${shadeTo}, transparent, var(--color-ink))` }}
        className="pointer-events-none absolute inset-0 rounded-[inherit]"
      />
    </motion.div>
  )

  return (
    <div {...props} className={cn('grid min-w-0', className)}>
      {face(children, !flipped, { rotateY: rotate, opacity: frontOpacity }, 'right')}
      {back !== undefined && face(back, flipped, { rotateY: backRotate, opacity: backOpacity }, 'left')}
    </div>
  )
}
