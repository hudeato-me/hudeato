import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { cn } from '~/lib/cn'

// これより早く届く読み込みには、骨組みを見せない（app.css の skeleton-delay と同じ値）
const SHOW_AFTER_MS = 150
// 骨組みが別の骨組みに替わるのを、同じ待ちとみなす間
const HANDOVER_MS = 100

const mounted = new Set<Element>()
let removedVisibleAt = -Infinity

// 隠された側（display: none）は、待ちの動きが走らず不透明に見えるので、大きさでも確かめる
const isVisible = (element: Element) =>
  element.getClientRects().length > 0 && getComputedStyle(element).opacity !== '0'

/**
 * 待ち始めてから 150ms は見せない。直前まで骨組みが出ていた所では、待ち直さずに続ける
 * （一度消えてまた現れると、ちらついて見える）
 */
function useSkeletonDelay() {
  const ref = useRef<HTMLElement>(null)
  const [isContinued] = useState(
    () => [...mounted].some(isVisible) || performance.now() - removedVisibleAt < HANDOVER_MS,
  )
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const startedAt = performance.now()
    mounted.add(element)
    return () => {
      mounted.delete(element)
      // 取り外しのあとでは見た目を読めないので、経った時間でも確かめる
      if (isContinued || performance.now() - startedAt >= SHOW_AFTER_MS) {
        removedVisibleAt = performance.now()
      }
    }
  }, [isContinued])
  return { ref, className: isContinued ? undefined : 'skeleton-delay' }
}

/** 読み込み中の場所取り。本物と同じ大きさにして、届いたときにレイアウトが動かないようにする。 */
export function Skeleton({ className }: { className?: string }) {
  const delay = useSkeletonDelay()
  return (
    <span
      ref={delay.ref as Ref<HTMLSpanElement>}
      aria-hidden="true"
      className={cn('block rounded-control bg-wash', delay.className, className)}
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
  const delay = useSkeletonDelay()
  return (
    <div
      ref={delay.ref as Ref<HTMLDivElement>}
      role="status"
      aria-busy="true"
      className={cn(delay.className, className)}
    >
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}
