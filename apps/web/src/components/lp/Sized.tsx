import type { ReactNode } from 'react'

/**
 * 書き終えたときの大きさを先に取っておく。1行ずつ伸びて下の欄を押し下げないようにする。
 * children は full と同じ見た目の文字にする
 */
export function Sized({ full, className, children }: { full: string; className: string; children: ReactNode }) {
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)] ${className}`}>
      <span aria-hidden className="invisible [grid-area:1/1]">
        {full}
      </span>
      <div className="[grid-area:1/1]">{children}</div>
    </div>
  )
}
