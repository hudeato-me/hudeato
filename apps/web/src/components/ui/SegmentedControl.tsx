import { animate, motion, useMotionTemplate, useMotionValue } from 'motion/react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { haptic } from '~/lib/haptic'
import { cn } from '~/lib/cn'
import { isKeyboardInput, prefersReducedMotion, SPRING_SNAP } from '~/lib/motion'
import { HapticOverlay } from './haptic'

export interface SegmentOption<T extends string> {
  value: T
  label: string
  icon?: ReactNode
}

export interface SegmentedControlProps<T extends string> {
  /** 何を選ぶのか（読み上げ用） */
  label: string
  options: ReadonlyArray<SegmentOption<T>>
  value: T
  onChange: (value: T) => void
  size?: 'sm' | 'md'
  block?: boolean
  className?: string
}

const STEP_BY_KEY: Record<string, number> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
}

/**
 * 少数の選択肢から1つ選ぶ。矢印キーで移る。
 * 墨の面が滑り、面の下にある部分だけ文字が白抜きになる（同じ並びをもう1枚重ねて切り抜く）。
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  size = 'md',
  block = false,
  className,
}: SegmentedControlProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const selectedIndex = options.findIndex((option) => option.value === value)
  // 面の四辺（コンテナの各辺からの距離）
  const left = useMotionValue(0)
  const right = useMotionValue(0)
  const top = useMotionValue(0)
  const bottom = useMotionValue(0)
  const clipPath = useMotionTemplate`inset(${top}px ${right}px ${bottom}px ${left}px round 999px)`
  const [isMeasured, setMeasured] = useState(false)
  const lastIndexRef = useRef(selectedIndex)

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const place = (slide: boolean) => {
      const item = itemRefs.current[selectedIndex]
      if (!item) {
        setMeasured(false)
        return
      }
      const move = (edge: typeof left, to: number) => {
        if (slide) animate(edge, to, SPRING_SNAP)
        else edge.jump(to)
      }
      move(left, item.offsetLeft)
      move(right, container.clientWidth - item.offsetLeft - item.offsetWidth)
      top.jump(item.offsetTop)
      bottom.jump(container.clientHeight - item.offsetTop - item.offsetHeight)
      setMeasured(true)
    }
    const changed = lastIndexRef.current !== selectedIndex && lastIndexRef.current >= 0
    lastIndexRef.current = selectedIndex
    place(changed && !isKeyboardInput() && !prefersReducedMotion())
    // 幅が変わったら、動かさずに置き直す
    let width = container.clientWidth
    const observer = new ResizeObserver(() => {
      if (container.clientWidth === width) return
      width = container.clientWidth
      place(false)
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [selectedIndex, options.length, left, right, top, bottom])

  const select = (index: number) => {
    const option = options[index]
    if (!option || option.value === value) return
    haptic('light')
    onChange(option.value)
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    let next: number
    if (event.key in STEP_BY_KEY) {
      next = (Math.max(selectedIndex, 0) + STEP_BY_KEY[event.key] + options.length) % options.length
    } else if (event.key === 'Home') {
      next = 0
    } else if (event.key === 'End') {
      next = options.length - 1
    } else {
      return
    }
    event.preventDefault()
    select(next)
    itemRefs.current[next]?.focus()
  }

  const itemClass = cn(
    'flex min-w-0 items-center justify-center gap-1.5 rounded-full whitespace-nowrap',
    size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm',
    block && 'flex-1',
  )

  return (
    <div
      ref={containerRef}
      role="radiogroup"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={cn(
        'relative inline-flex max-w-full items-center gap-0.5 rounded-full bg-wash p-1',
        block && 'flex w-full',
        className,
      )}
    >
      {options.map((option, index) => {
        const isSelected = option.value === value
        return (
          <button
            key={option.value}
            ref={(element) => {
              itemRefs.current[index] = element
            }}
            type="button"
            role="radio"
            aria-checked={isSelected}
            tabIndex={isSelected || (selectedIndex < 0 && index === 0) ? 0 : -1}
            onClick={() => select(index)}
            className={cn(
              itemClass,
              'relative transition-colors',
              size === 'sm' && 'before:absolute before:inset-x-0 before:-inset-y-1.5',
              // 面の位置を測る前（サーバー描画）は、選んでいる項目そのものを塗る
              isSelected && !isMeasured ? 'bg-ink text-paper' : 'text-ink-muted hover:text-ink',
            )}
          >
            {option.icon}
            {option.label}
            <HapticOverlay />
          </button>
        )
      })}
      <motion.div
        aria-hidden="true"
        style={{ clipPath, visibility: isMeasured ? 'visible' : 'hidden' }}
        className="pointer-events-none absolute inset-0 flex items-center gap-0.5 bg-ink p-1 text-paper"
      >
        {options.map((option) => (
          <span key={option.value} className={itemClass}>
            {option.icon}
            {option.label}
          </span>
        ))}
      </motion.div>
    </div>
  )
}
