import type { WordTextsResponse } from '@hudeato/schema'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useFlightTarget, wordFlightId } from '~/components/motion/flight'
import { wordRenderKey } from '~/hooks/use-words'
import {
  layoutCascade,
  nearestInDirection,
  nearestToPoint,
  type CascadeLayout,
  type Direction,
  type Placement,
} from '~/lib/cascade/layout'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'

type Item = WordTextsResponse['items'][number]

const FONT_FAMILY = "'Yuji Syuku', 'Klee One', serif"
// 筆書体の欧文は字間が広いので詰める(em)
const LATIN_TRACKING = -0.05
const LATIN = /^[\u0020-\u024F…’“”]+$/
// 書き入れる動きを見せるのは新しい言葉だけ。ほかは最初から紙にある
const WRITE_MAX = 16
const WRITE_STAGGER_MS = 42
// 幅がこれより小さく変わっただけなら、置き直さない
const RELAYOUT_THRESHOLD = 8

// ホームへ戻るたびに書き直さず、言葉の場所も変えないための控え
const layouts = new Map<string, CascadeLayout>()
const written = new Map<string, Set<string>>()

let canvas: CanvasRenderingContext2D | null = null

const measureWidth = (text: string) => {
  canvas ??= document.createElement('canvas').getContext('2d')
  if (!canvas) return [...text].length
  canvas.font = `100px ${FONT_FAMILY}`
  const width = canvas.measureText(text).width / 100
  return LATIN.test(text) ? width + [...text].length * LATIN_TRACKING : width
}

const ARROWS: Record<string, Direction> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
}

/** 筆の書体が届いてから測る。届かなくても、代わりの書体で置く */
function useBrushFont(text: string) {
  const [isReady, setReady] = useState(false)
  useEffect(() => {
    if (!text) return
    let isActive = true
    const ready = () => isActive && setReady(true)
    // 通信が遅いときに、いつまでも白紙にしない
    const timer = setTimeout(ready, 1500)
    void document.fonts.load(`32px 'Yuji Syuku'`, text).then(ready, ready)
    return () => {
      isActive = false
      clearTimeout(timer)
    }
  }, [text])
  return isReady
}

function useElementSize() {
  const [element, setElement] = useState<HTMLElement | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    if (!element) return
    // ここで大きさを読むと、描画の前に画面全体の配置を計算させて長い処理になる。
    // ResizeObserver は監視を始めた直後にも、配置を終えたところで知らせる
    const update = () => {
      const width = element.clientWidth
      const height = element.clientHeight
      setSize((previous) =>
        Math.abs(previous.width - width) < RELAYOUT_THRESHOLD &&
        Math.abs(previous.height - height) < RELAYOUT_THRESHOLD
          ? previous
          : { width, height },
      )
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return [setElement, size] as const
}

/**
 * 集めた言葉が筆で置かれた紙。言葉を選ぶと詳しく見られる。
 * 矢印キーで隣の言葉へ移れる
 */
export function WordCascade({
  setId,
  items,
  onOpen,
  onOverflow,
  className,
}: {
  setId: string
  /** 新しい順 */
  items: Item[]
  onOpen: (wordId: string) => void
  /** 紙に置ききれなかった数が変わった */
  onOverflow?: (count: number) => void
  className?: string
}) {
  const [ref, size] = useElementSize()
  const words = useMemo(() => items.map((item) => ({ id: wordRenderKey(item.id), text: item.text })), [items])
  const isFontReady = useBrushFont(useMemo(() => words.map((word) => word.text).join(''), [words]))

  const layout = useMemo(() => {
    if (!isFontReady || size.width === 0) return null
    const isNarrow = size.width < 560
    const next = layoutCascade(words, {
      ...size,
      measure: measureWidth,
      minSize: isNarrow ? 16 : 17,
      maxSize: isNarrow ? 46 : 64,
      previous: layouts.get(setId),
    })
    layouts.set(setId, next)
    return next
  }, [words, size, isFontReady, setId])

  const realIds = useMemo(() => new Map(items.map((item) => [wordRenderKey(item.id), item.id])), [items])

  // 初めて見る言葉に、書き入れる順番を割り当てる（大きい言葉を最後に書く）
  const writing = useMemo(() => {
    const seen = written.get(setId)
    const fresh = (layout?.placements ?? []).filter((p) => !seen?.has(p.id)).slice(0, WRITE_MAX)
    return new Map(fresh.map((p, index) => [p.id, (fresh.length - 1 - index) * WRITE_STAGGER_MS]))
  }, [layout, setId])

  useEffect(() => {
    if (!layout) return
    const seen = written.get(setId) ?? new Set<string>()
    layout.placements.forEach((p) => seen.add(p.id))
    written.set(setId, seen)
  }, [layout, setId])

  const onOverflowRef = useRef(onOverflow)
  onOverflowRef.current = onOverflow
  useEffect(() => {
    if (layout) onOverflowRef.current?.(layout.overflow)
  }, [layout])

  const [tabStop, setTabStop] = useState<string | null>(null)
  const tabStopId = layout?.placements.some((p) => p.id === tabStop) ? tabStop : layout?.placements[0]?.id
  const buttons = useRef(new Map<string, HTMLButtonElement>())

  const open = (id: string) => {
    haptic('light')
    onOpen(realIds.get(id) ?? id)
  }
  // 描き直さない言葉にも、いまの id の対応で開かせる
  const openRef = useRef(open)
  openRef.current = open
  const openStable = useRef((id: string) => openRef.current(id)).current

  const handleKeyDown = (event: KeyboardEvent) => {
    const direction = ARROWS[event.key]
    if (!direction || !layout || !tabStopId) return
    event.preventDefault()
    const next = nearestInDirection(layout.placements, tabStopId, direction)
    if (next) buttons.current.get(next)?.focus()
  }

  // 言葉の少し外を指しても、いちばん近い言葉を開く
  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!layout || (event.target as Element).closest('button')) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const near = nearestToPoint(layout.placements, event.clientX - bounds.left, event.clientY - bounds.top)
    if (near) open(near.id)
  }

  const emphasized = Math.max(8, Math.ceil((layout?.placements.length ?? 0) * 0.25))

  return (
    <div className={cn('relative', className)}>
      <div
        ref={ref}
        role="group"
        aria-label="集めた言葉"
        onKeyDown={handleKeyDown}
        onClick={handleClick}
        // ログインから入るときは、言葉を置き終えるまで前の画面を残す
        data-enter-pending={(!layout && words.length > 0) || undefined}
        className="absolute inset-3 lg:inset-5"
      >
        {layout?.placements.map((placement, rank) => (
          <CascadeItem
            key={placement.id}
            placement={placement}
            isFaded={rank >= emphasized}
            writeDelay={writing.get(placement.id)}
            isTabStop={placement.id === tabStopId}
            onOpen={openStable}
            onFocus={setTabStop}
            buttons={buttons.current}
          />
        ))}
      </div>
    </div>
  )
}

const CascadeItem = memo(
  function CascadeItem({
    placement,
    isFaded,
    writeDelay,
    isTabStop,
    onOpen,
    onFocus,
    buttons,
  }: {
    placement: Placement
    isFaded: boolean
    writeDelay: number | undefined
    isTabStop: boolean
    onOpen: (id: string) => void
    onFocus: (id: string) => void
    buttons: Map<string, HTMLButtonElement>
  }) {
    const flightRef = useFlightTarget(wordFlightId(placement.id), 'slot')
    const { id, x, y, width, height, size, vertical, label } = placement
    return (
      <button
        ref={(element) => {
          if (element) buttons.set(id, element)
          else buttons.delete(id)
        }}
        type="button"
        tabIndex={isTabStop ? 0 : -1}
        onClick={() => onOpen(id)}
        onFocus={() => onFocus(id)}
        style={{ left: x, top: y, width, height, fontSize: size }}
        className={cn(
          'absolute flex items-center justify-center whitespace-nowrap rounded-sm font-brush leading-none transition-colors hover:text-accent',
          isFaded ? 'text-ink-muted' : 'text-ink',
        )}
      >
        <span
          ref={flightRef}
          data-write={writeDelay === undefined ? undefined : vertical ? 'down' : 'across'}
          style={{
            animationDelay: writeDelay === undefined ? undefined : `${writeDelay}ms`,
            writingMode: vertical ? 'vertical-rl' : undefined,
            letterSpacing: LATIN.test(label) ? `${LATIN_TRACKING}em` : undefined,
          }}
          className="inline-block"
        >
          {label}
        </span>
      </button>
    )
  },
  // 置き場所と見た目が同じなら描き直さない
  (a, b) =>
    a.placement === b.placement &&
    a.isFaded === b.isFaded &&
    a.isTabStop === b.isTabStop &&
    (a.writeDelay === undefined) === (b.writeDelay === undefined),
)
