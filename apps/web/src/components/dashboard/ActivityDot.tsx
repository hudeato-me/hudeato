interface ActivityDotProps {
  seed: number
  level: number
  /** 指したときに出す日付と数 */
  label?: string
  isToday?: boolean
}

function seededRandom(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453123
  return value - Math.floor(value)
}

// 集めた日（1語以上）の墨の濃さ。集めた量の4段階
const INK_BY_LEVEL = [0.3, 0.46, 0.62, 0.8]
// 集めていない日は、にじみの無いごく小さな点にする。集めた日の薄い墨と取り違えないように
const EMPTY_DOT = { radius: 1.3, opacity: 0.28 }

function createBrushBlobPath(seed: number, cx: number, cy: number, radius: number) {
  const pointCount = 14
  const points = Array.from({ length: pointCount }, (_, index) => {
    const angle = (Math.PI * 2 * index) / pointCount
    const primaryNoise = seededRandom(seed * 17 + index) * 0.42 - 0.2
    const secondaryNoise = seededRandom(seed * 31 + index) * 0.24 - 0.12
    const localRadius = radius * (1 + primaryNoise + secondaryNoise)
    const x = cx + Math.cos(angle) * localRadius
    const y = cy + Math.sin(angle) * localRadius
    return { x, y }
  })

  return points.reduce((path, point, index) => {
    if (index === 0) {
      return `M ${point.x.toFixed(2)} ${point.y.toFixed(2)}`
    }
    return `${path} L ${point.x.toFixed(2)} ${point.y.toFixed(2)}`
  }, '') + ' Z'
}

// 筆で置いた墨のにじみ。日ごとに形が少し違う
function InkBlot({ seed, opacity }: { seed: number; opacity: number }) {
  const cx = 10 + (seededRandom(seed * 5) - 0.5) * 1
  const cy = 10 + (seededRandom(seed * 7) - 0.5) * 1
  const dotFillScale = 1.2
  const baseRadius = (5 + seededRandom(seed * 11) * 1.2) * dotFillScale
  const corePath = createBrushBlobPath(seed, cx, cy, baseRadius)

  const washPathA = createBrushBlobPath(
    seed + 100,
    cx - 0.8 + seededRandom(seed * 13) * 0.8,
    cy - 0.4 + seededRandom(seed * 19) * 0.7,
    baseRadius * (0.9 + seededRandom(seed * 23) * 0.1),
  )

  const washPathB = createBrushBlobPath(
    seed + 200,
    cx + 0.5 - seededRandom(seed * 29) * 1,
    cy + 0.25 - seededRandom(seed * 31) * 0.9,
    baseRadius * (0.78 + seededRandom(seed * 37) * 0.12),
  )

  const blurId = `brush-dot-blur-${seed}`

  return (
    <>
      <defs>
        <filter id={blurId} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="0.45" />
        </filter>
      </defs>
      <g filter={`url(#${blurId})`}>
        <path d={corePath} fill="currentColor" opacity={opacity} />
        <path d={washPathA} fill="currentColor" opacity={opacity * 0.3} />
        <path d={washPathB} fill="currentColor" opacity={opacity * 0.25} />
      </g>
    </>
  )
}

export function ActivityDot({ seed, level, label, isToday }: ActivityDotProps) {
  return (
    <div className="relative group flex items-center justify-center h-[var(--cell-size)] w-[var(--cell-size)]">
      <svg aria-hidden="true" viewBox="0 0 20 20" className="w-full h-full text-ink">
        {/* 今日の升は細い輪で示す */}
        {isToday && (
          <circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.55" />
        )}

        {level > 0 ? (
          <InkBlot seed={seed} opacity={INK_BY_LEVEL[Math.min(level, INK_BY_LEVEL.length) - 1]} />
        ) : (
          <circle cx="10" cy="10" r={EMPTY_DOT.radius} fill="currentColor" opacity={EMPTY_DOT.opacity} />
        )}
      </svg>
      {label && (
        <div className="pointer-events-none absolute bottom-full mb-1 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity bg-ink text-paper text-[10px] px-2 py-1 rounded-md z-50 whitespace-nowrap shadow-md">
          {label}
        </div>
      )}
    </div>
  )
}
