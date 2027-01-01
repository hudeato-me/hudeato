import { createContext, useContext, useId, type CSSProperties, type ReactNode } from 'react'
import { motion, useReducedMotion, type Variants } from 'motion/react'

// LP のイラストは「インクの線 + 1〜2色のベタ塗り」で統一する。
// 線はスクロールで画面に入ったときに一筆ずつ描かれる（= 筆跡）。
export const DOODLE = {
  ink: '#2a2f3a',
  paper: '#ffffff',
  pink: '#ff7a98',
  pinkSoft: '#ffd3de',
  yellow: '#ffe08a',
  sky: '#bfe2ff',
  mint: '#bdeed3',
  lilac: '#ddd3ff',
  peach: '#ffd9bf',
  orange: '#ff9f5a',
  green: '#3fc486',
  blue: '#5aa6ff',
  ghost: '#cbd5e1',
  muted: '#94a3b8',
} as const

const EASE_DRAW = [0.65, 0, 0.35, 1] as const
const EASE_POP = [0.34, 1.56, 0.64, 1] as const

type Timing = { delay: number; instant: boolean; duration?: number }

const drawVariants: Variants = {
  hidden: { pathLength: 0, opacity: 0 },
  visible: ({ delay, instant, duration = 0.7 }: Timing) => ({
    pathLength: 1,
    opacity: 1,
    transition: instant
      ? { duration: 0 }
      : {
          pathLength: { delay, duration, ease: EASE_DRAW },
          opacity: { delay, duration: 0.01 },
        },
  }),
}

const popVariants: Variants = {
  hidden: { opacity: 0, scale: 0.6 },
  visible: ({ delay, instant }: Timing) => ({
    opacity: 1,
    scale: 1,
    transition: instant ? { duration: 0 } : { delay, duration: 0.55, ease: EASE_POP },
  }),
}

const fadeVariants: Variants = {
  hidden: { opacity: 0, y: 4 },
  visible: ({ delay, instant }: Timing) => ({
    opacity: 1,
    y: 0,
    transition: instant ? { duration: 0 } : { delay, duration: 0.45, ease: 'easeOut' },
  }),
}

type DoodleContextValue = { filterId: string; instant: boolean }
const DoodleContext = createContext<DoodleContextValue>({ filterId: '', instant: false })

function useTiming(delay: number, duration?: number): Timing {
  const { instant } = useContext(DoodleContext)
  return { delay, instant, duration }
}

/**
 * イラストのキャンバス。画面に 35% 入ったら子要素の線を描き始める。
 * 動きを減らす設定のユーザーには最初から描き終えた状態を見せる。
 */
export function Doodle({
  viewBox,
  label,
  className,
  children,
}: {
  viewBox: string
  label: string
  className?: string
  children: ReactNode
}) {
  const filterId = `wobble-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const instant = useReducedMotion() ?? false

  return (
    <DoodleContext.Provider value={{ filterId, instant }}>
      <motion.svg
        viewBox={viewBox}
        role="img"
        aria-label={label}
        className={className}
        initial="hidden"
        // 動きを減らす設定では、画面に入るのを待たず描き終えた状態をすぐに見せる
        {...(instant
          ? { animate: 'visible' }
          : { whileInView: 'visible', viewport: { once: true, amount: 0.35 } })}
        overflow="visible"
      >
        <defs>
          {/*
            線に手描きのゆらぎを与える。文字は崩したくないので Wobble の外に置く。
            範囲は包んだ図形の外接矩形基準。高さ（幅）0 の水平線・垂直線だけを包むと範囲がつぶれて消えるので、
            そういう線は Wobble に入れない
          */}
          <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="1" seed="4" />
            <feDisplacementMap in="SourceGraphic" scale="1.8" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
        {children}
      </motion.svg>
    </DoodleContext.Provider>
  )
}

/** 手描きのゆらぎをかける範囲。線と塗りだけを入れる */
export function Wobble({ children }: { children: ReactNode }) {
  const { filterId } = useContext(DoodleContext)
  return <g filter={`url(#${filterId})`}>{children}</g>
}

/** インクの線。pathLength で一筆書きのように現れる */
export function Ink({
  d,
  delay = 0,
  color = DOODLE.ink,
  width = 2.5,
  duration,
}: {
  d: string
  delay?: number
  color?: string
  width?: number
  /** 描き終わるまでの秒数。長い線はゆっくり描く */
  duration?: number
}) {
  return (
    <motion.path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      variants={drawVariants}
      className="lp-draw"
      custom={useTiming(delay, duration)}
    />
  )
}

/** ベタ塗り。ぽんっと弾むように現れる */
export function Paint({
  d,
  delay = 0,
  color,
  opacity,
  stroke,
  dash,
  width = 2,
}: {
  d: string
  delay?: number
  color?: string
  opacity?: number
  stroke?: string
  dash?: string
  width?: number
}) {
  return (
    <motion.path
      d={d}
      fill={color ?? 'none'}
      fillOpacity={opacity}
      stroke={stroke}
      strokeOpacity={stroke ? opacity : undefined}
      strokeWidth={stroke ? width : undefined}
      strokeDasharray={dash}
      strokeLinecap="round"
      variants={popVariants}
      className="lp-reveal"
      custom={useTiming(delay)}
    />
  )
}

/** イラスト内の文字。ゆらぎをかけずに読みやすさを保つ */
export function Label({
  x,
  y,
  children,
  delay = 0,
  size = 12,
  weight = 700,
  color = DOODLE.ink,
  anchor = 'middle',
  latin = false,
  vertical = false,
}: {
  x: number
  y: number
  children: ReactNode
  delay?: number
  size?: number
  weight?: number
  color?: string
  anchor?: 'start' | 'middle' | 'end'
  latin?: boolean
  vertical?: boolean
}) {
  const style: CSSProperties = {
    fontFamily: latin ? 'Comfortaa, sans-serif' : undefined,
    writingMode: vertical ? 'vertical-rl' : undefined,
    letterSpacing: vertical ? '0.08em' : undefined,
  }
  return (
    <motion.text
      x={x}
      y={y}
      fontSize={size}
      fontWeight={weight}
      fill={color}
      textAnchor={anchor}
      style={style}
      variants={fadeVariants}
      className="lp-reveal"
      custom={useTiming(delay)}
    >
      {children}
    </motion.text>
  )
}

/** 4 方向にとがった、きらきら */
export function Sparkle({
  x,
  y,
  size,
  color,
  delay = 0,
  twinkleDelay = 0,
}: {
  x: number
  y: number
  size: number
  color: string
  delay?: number
  twinkleDelay?: number
}) {
  const s = size
  const k = s * 0.18
  const d = `M0 ${-s} C${k} ${-k} ${k} ${-k} ${s} 0 C${k} ${k} ${k} ${k} 0 ${s} C${-k} ${k} ${-k} ${k} ${-s} 0 C${-k} ${-k} ${-k} ${-k} 0 ${-s} Z`
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="doodle-twinkle" style={{ animationDelay: `${twinkleDelay}s` }}>
        <Paint d={d} color={color} delay={delay} />
        <Ink d={d} delay={delay} width={2} />
      </g>
    </g>
  )
}

// ---- path helpers -------------------------------------------------------

export function roundedRect(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2)
  return [
    `M${x + rr} ${y}`,
    `H${x + w - rr}`,
    `Q${x + w} ${y} ${x + w} ${y + rr}`,
    `V${y + h - rr}`,
    `Q${x + w} ${y + h} ${x + w - rr} ${y + h}`,
    `H${x + rr}`,
    `Q${x} ${y + h} ${x} ${y + h - rr}`,
    `V${y + rr}`,
    `Q${x} ${y} ${x + rr} ${y}`,
    'Z',
  ].join(' ')
}

export function circle(cx: number, cy: number, r: number) {
  return `M${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx + r} ${cy} A${r} ${r} 0 1 0 ${cx - r} ${cy} Z`
}

export function ellipse(cx: number, cy: number, rx: number, ry: number) {
  return `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`
}

/** 手書き文字に見える波線。x1 から x2 まで振幅 amp で波打つ */
export function scribble(x1: number, x2: number, y: number, amp = 3, step = 8) {
  const segments = Math.max(1, Math.round((x2 - x1) / step))
  const w = (x2 - x1) / segments
  let d = `M${x1} ${y} q${w / 2} ${-amp} ${w} 0`
  for (let i = 1; i < segments; i++) d += ` t${w} 0`
  return d
}
