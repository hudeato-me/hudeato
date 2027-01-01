import { cn } from '~/lib/cn'

// 文字色を引き継ぐ小さなスピナー。ボタンの中など、形の分かる場所でだけ使う
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent',
        className,
      )}
    />
  )
}
