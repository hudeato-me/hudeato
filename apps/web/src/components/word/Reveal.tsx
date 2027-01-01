import type { ReactNode } from 'react'
import { cn } from '~/lib/cn'

/** 場所は先に取り、使えるようになったら濃さだけで現す（下の内容を跳ねさせない） */
export function Reveal({
  show,
  className,
  children,
}: {
  show: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      inert={!show}
      className={cn('transition-opacity duration-(--motion-enter) ease-out', !show && 'opacity-0', className)}
    >
      {children}
    </div>
  )
}
