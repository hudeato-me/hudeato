import { motion } from 'motion/react'
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { haptic } from '~/lib/haptic'
import { cn } from '~/lib/cn'
import { EASE_BRUSH } from '~/lib/motion'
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

/** 少数の選択肢から1つ選ぶ。矢印キーで移り、選択の面が滑って追いかける。 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  size = 'md',
  block = false,
  className,
}: SegmentedControlProps<T>) {
  const thumbId = useId()
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const selectedIndex = options.findIndex((option) => option.value === value)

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

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={cn(
        'inline-flex max-w-full items-center gap-0.5 rounded-full bg-wash p-1',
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
              'relative flex min-w-0 items-center justify-center gap-1.5 rounded-full whitespace-nowrap transition-colors duration-150',
              size === 'sm'
                ? 'h-8 px-3 text-[13px] before:absolute before:inset-x-0 before:-inset-y-1.5'
                : 'h-10 px-4 text-sm',
              block && 'flex-1',
              isSelected ? 'font-medium text-ink' : 'text-ink-muted hover:text-ink',
            )}
          >
            {isSelected && (
              <motion.span
                layoutId={thumbId}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-paper-raised shadow-paper ring-1 ring-line"
                transition={{ duration: 0.25, ease: EASE_BRUSH }}
              />
            )}
            <span className="relative flex items-center gap-1.5">
              {option.icon}
              {option.label}
            </span>
            <HapticOverlay />
          </button>
        )
      })}
    </div>
  )
}
