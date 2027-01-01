import { cn } from '~/lib/cn'

/** 待ちの印。墨の線が伸びていく（回る印は使わない）。読み上げの状態は呼び出し側で持つ。 */
export function InkWaiting({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('block h-0.5 w-4 overflow-hidden rounded-full', className)}>
      <span className="block h-full animate-ink-wait rounded-full bg-current" />
    </span>
  )
}
