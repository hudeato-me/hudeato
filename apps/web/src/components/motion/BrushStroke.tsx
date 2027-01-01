import { useEffect, useState, type CSSProperties } from 'react'
import { cn } from '~/lib/cn'

// 横 300・縦 12 の升に描いた筆跡。置き始めは太く、中ほどで痩せ、払いで細る。
// 細い線は毛先のかすれ。横に引き伸ばしても太さの表情が残るよう、塗りの形で持つ
const STROKES = {
  /** 言葉や見出しの下線 */
  underline: [
    'M3 6.6C4 5.2 7.5 4.7 14 5C52 6.5 98 4.4 150 4.6C205 4.8 252 3.9 286 2.7C294 2.4 299 2.9 296.5 3.9C288 5.6 262 6.7 218 7.4C160 8.2 96 7.7 48 8.9C28 9.4 13 10.4 7 9.9C3 9.5 2 8.1 3 6.6Z',
    'M22 10.6C74 9.4 128 10.1 196 8.9C214 8.6 232 8.5 240 8.8C214 9.8 168 10.4 118 10.9C84 11.2 46 11.5 22 10.6Z',
  ],
  /** 進み具合。端まで太さの揃った筆跡 */
  progress: [
    'M3 6.2C3.5 3.8 7 2.6 14 2.9C60 4.2 110 3 168 2.9C222 2.8 268 2.4 292 3C298 3.2 299.6 5.4 298 6.8C295 9 270 8.8 234 9C170 9.4 104 9 52 9.6C28 9.9 12 10 7 9.2C3.6 8.6 2.7 7.6 3 6.2Z',
    'M24 11C80 10.2 140 10.8 206 10.2C230 10 252 9.8 262 10C236 11 180 11.4 128 11.6C90 11.7 50 11.6 24 11Z',
  ],
  /** 区切り。細く静かな線 */
  divider: [
    'M4 6.4C7 5.6 16 5.7 34 5.9C92 6.4 166 5.2 232 5.5C264 5.6 288 5.3 297 5.8C288 6.6 262 6.7 226 6.8C158 7 96 7.5 40 7.4C20 7.4 6 7.8 4 6.4Z',
  ],
  /** 正解に引く一筆。太く、わずかに右上がり */
  answer: [
    'M2.5 7.4C2 5.3 6 3.6 13 4.1C45 6 96 3.6 152 3.5C206 3.3 256 2.5 288 1C296 0.6 299.5 1.6 297 3.1C290 5.9 262 7.4 220 8.2C164 9.4 104 8.6 56 10.1C33 10.8 15 12 8 11.2C3.5 10.6 2.8 9 2.5 7.4Z',
    'M30 11.7C90 10.2 150 11 214 9.6C236 9.1 262 8.4 272 8.6C250 10.2 190 11.4 138 11.8C100 12.1 58 12.4 30 11.7Z',
    'M236 0.9C254 0.3 276 0 290 0.2C276 0.9 254 1.5 240 1.6Z',
  ],
} as const

export type BrushVariant = keyof typeof STROKES

export interface BrushStrokeProps {
  variant?: BrushVariant
  /** false の間は引かれていない。true にすると左から引く */
  draw?: boolean
  /** 画面に出たときにも引く（既定は、出た時点で引き終わっている） */
  drawOnMount?: boolean
  /** 進捗（0〜1）。渡すと draw の代わりにこの位置まで引く */
  progress?: number
  /** 引き始めを遅らせる(ms) */
  delayMs?: number
  /** 色は text-*、大きさは w-* h-* で指定する */
  className?: string
}

/** 一筆の線。飾りなので読み上げない。意味は周りの文言で伝える。 */
export function BrushStroke({
  variant = 'underline',
  draw = true,
  drawOnMount = false,
  progress,
  delayMs = 0,
  className,
}: BrushStrokeProps) {
  const [isArmed, setArmed] = useState(!drawOnMount)
  // 引く前の状態を一度描いてから切り替えると、そこから引かれる
  useEffect(() => {
    if (isArmed) return
    const frame = requestAnimationFrame(() => setArmed(true))
    return () => cancelAnimationFrame(frame)
  }, [isArmed])

  const amount = !isArmed ? 0 : progress !== undefined ? Math.min(Math.max(progress, 0), 1) : draw ? 1 : 0

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 300 12"
      preserveAspectRatio="none"
      data-brush={variant}
      style={
        {
          clipPath: `inset(-20% ${(1 - amount) * 100}% -20% 0)`,
          '--brush-delay': `${delayMs}ms`,
        } as CSSProperties
      }
      className={cn('ink-brush block h-2 w-full fill-current', !amount && 'ink-brush-empty', className)}
    >
      {STROKES[variant].map((path, index) => (
        <path key={path} d={path} opacity={index === 0 ? 1 : 0.45} />
      ))}
    </svg>
  )
}
