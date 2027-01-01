import { useSyncExternalStore } from 'react'

const subscribe = (onChange: () => void) => {
  const viewport = window.visualViewport
  viewport?.addEventListener('resize', onChange)
  viewport?.addEventListener('scroll', onChange)
  return () => {
    viewport?.removeEventListener('resize', onChange)
    viewport?.removeEventListener('scroll', onChange)
  }
}

const readInset = () => {
  const viewport = window.visualViewport
  if (!viewport || viewport.scale > 1) return 0
  return Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop))
}

/**
 * 画面キーボードが下から覆っている高さ（px）。
 * iOS はキーボードが出ても固定配置の下端が上がらないため、下に置く入力欄はこのぶん持ち上げる。
 */
export const useKeyboardInset = () => useSyncExternalStore(subscribe, readInset, () => 0)
