import { useLayoutEffect, useState, type RefObject } from 'react'

export interface WindowRange {
  start: number
  end: number
}

// 描画していない行が見えないように、上下に余分に描く数
const OVERSCAN = 8
// 高さを測る前に描く数
const INITIAL_ROWS = 24

/**
 * 画面のスクロールに合わせて、高さの揃った行のうち描くべき範囲を返す。
 * 何千件あっても、DOM に置くのは画面に入る分だけにする
 */
export function useWindowRange(
  ref: RefObject<HTMLElement | null>,
  count: number,
  rowHeight: number,
): WindowRange {
  const [range, setRange] = useState<WindowRange>({ start: 0, end: INITIAL_ROWS })

  useLayoutEffect(() => {
    const update = () => {
      const element = ref.current
      if (!element) return
      const top = element.getBoundingClientRect().top
      const start = Math.max(0, Math.floor(-top / rowHeight) - OVERSCAN)
      const end = Math.max(0, Math.ceil((window.innerHeight - top) / rowHeight) + OVERSCAN)
      setRange((previous) =>
        previous.start === start && previous.end === end ? previous : { start, end },
      )
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [ref, count, rowHeight])

  return { start: Math.min(range.start, count), end: Math.min(range.end, count) }
}
