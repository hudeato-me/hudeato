let lockCount = 0
let restore: (() => void) | null = null

/** 背面のスクロールを止める。重ねて呼べて、最後の1つが解除されたときに戻す。 */
export function lockScroll(): () => void {
  if (lockCount === 0) {
    const root = document.documentElement
    const { overflow, paddingRight } = root.style
    // スクロールバーが消えるぶん、画面が横にずれないように埋める
    const scrollbarWidth = window.innerWidth - root.clientWidth
    root.style.overflow = 'hidden'
    if (scrollbarWidth > 0) root.style.paddingRight = `${scrollbarWidth}px`
    restore = () => {
      root.style.overflow = overflow
      root.style.paddingRight = paddingRight
    }
  }
  lockCount += 1

  let isReleased = false
  return () => {
    if (isReleased) return
    isReleased = true
    lockCount -= 1
    if (lockCount === 0) restore?.()
  }
}
