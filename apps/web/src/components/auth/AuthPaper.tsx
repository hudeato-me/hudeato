import { cn } from '~/lib/cn'

/** ロゴ。書体はサイドバーと同じ */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn('text-xl font-medium tracking-tight', className)}
      style={{ fontFamily: 'Comfortaa, var(--font-sans)' }}
    >
      hudeato
    </span>
  )
}

/** ログイン状態を確かめる間の、紙だけの画面 */
export function AuthPaper() {
  return (
    <div role="status" className="flex min-h-dvh items-start bg-paper p-6 lg:p-10">
      <Wordmark />
      <span className="sr-only">読み込んでいます</span>
    </div>
  )
}
