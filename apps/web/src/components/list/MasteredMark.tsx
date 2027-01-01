import { cn } from '~/lib/cn'

/** 「覚えた」の印。朱筆の代わりに、常盤色のひと払い。draw のときは一筆で描く */
export function MasteredMark({ draw = false, className }: { draw?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex shrink-0 text-success', className)}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none">
        <path
          d="M4.5 12.8c2 1.4 3.6 3.1 5 5.2 2.6-4.9 5.8-8.6 10-11.6"
          pathLength={1}
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={draw ? 'animate-ink-check' : undefined}
        />
      </svg>
      <span className="sr-only">覚えた</span>
    </span>
  )
}
