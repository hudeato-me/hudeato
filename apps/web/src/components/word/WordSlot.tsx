import type { ReactNode } from 'react'
import { useFlightTarget, wordFlightId } from '~/components/motion/flight'
import { wordRenderKey } from '~/hooks/use-words'
import { cn } from '~/lib/cn'

/** 一覧などで言葉を置く場所。集めた直後は、紙片がここへ飛んでくる */
export function WordSlot({
  wordId,
  className,
  children,
}: {
  wordId: string
  className?: string
  children: ReactNode
}) {
  const ref = useFlightTarget(wordFlightId(wordRenderKey(wordId)))
  return (
    <span ref={ref} className={cn('inline-block max-w-full align-bottom', className)}>
      {children}
    </span>
  )
}
