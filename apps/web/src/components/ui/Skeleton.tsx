import type { ReactNode } from 'react'
import { cn } from '~/lib/cn'

/** 読み込み中の場所取り。本物と同じ大きさにして、届いたときにレイアウトが動かないようにする。 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block rounded-control bg-wash motion-safe:animate-pulse',
        className,
      )}
    />
  )
}

/** スケルトンのまとまり。読み上げには「読み込んでいます」だけを伝える。 */
export function SkeletonRegion({
  label = '読み込んでいます',
  className,
  children,
}: {
  label?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}
