import type { Transition } from 'motion/react'
import { useMediaQuery } from '~/hooks/use-media-query'
import { isKeyboardInput } from './input'
import { TRANSITION } from './tokens'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/** OS の「動きを減らす」設定か。描画の外（イベントや rAF）で使う */
export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia(REDUCED_MOTION_QUERY).matches

/** 同じく、描画に使うとき */
export const useReducedMotion = () => useMediaQuery(REDUCED_MOTION_QUERY)

/**
 * 画面の部品（メニュー・パレット・タブ・ハイライトなど）の transition。
 * キーボードから起こした操作なら 0ms にする。見せ場の動きには使わない。
 */
export const chromeTransition = (transition: Transition): Transition =>
  isKeyboardInput() ? TRANSITION.instant : transition
