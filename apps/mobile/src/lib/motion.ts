// 動きの定数。紙（すべる・めくれる・重なる）と墨（置く・のびる・乾く）の2語彙だけで組む。
// 画面の各所に数値を直書きせず、ここの名前で指定する。
import {
  Easing,
  ReduceMotion,
  withTiming,
  type AnimatableValue,
  type AnimationCallback,
  type WithSpringConfig,
} from 'react-native-reanimated'

/** 現れる・応える。最初の数フレームで大半が動く */
export const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1)
/** 紙が去るとき */
export const EASE_IN = Easing.bezier(0.55, 0, 1, 0.45)
/** 筆で線を引く */
export const EASE_BRUSH = Easing.bezier(0.22, 1, 0.36, 1)

/** タブ・ハイライト・セグメント。毎日何十回も触るもの */
export const SPRING_SNAP = { stiffness: 1000, damping: 63, mass: 1 } satisfies WithSpringConfig
/** 画面の要素 */
export const SPRING_UI = { stiffness: 420, damping: 38, mass: 1 } satisfies WithSpringConfig
/** シートなど大きな面 */
export const SPRING_SURFACE = { stiffness: 300, damping: 34, mass: 1 } satisfies WithSpringConfig
/** 集めた紙片の着地と、めくる札だけ。わずかに行き過ぎる */
export const SPRING_PAPER = { stiffness: 420, damping: 30, mass: 1 } satisfies WithSpringConfig
/** 一覧の行のスワイプ */
export const SPRING_ROW = { stiffness: 560, damping: 48, mass: 0.82 } satisfies WithSpringConfig

export const DURATION = {
  /** 閉じる操作への応答 */
  dismiss: 120,
  /** 退出 */
  exit: 140,
  /** 登場 */
  enter: 200,
  /** 紙に置いた墨が沈んで乾く */
  sink: 240,
  /** 筆の線を1本引く */
  stroke: 300,
} as const

/** 行をはじいて開く・閉じる速さ（px/s）と、ばねに渡す初速の上限 */
export const FLING = { open: 720, close: 320, max: 1500 } as const

export const clampVelocity = (velocity: number) => {
  'worklet'
  return Math.max(-FLING.max, Math.min(FLING.max, velocity))
}

/**
 * 不透明度と色だけの移り変わり。動きを減らす設定でも残す
 * （移動を消したあと、何が変わったかを伝えるのはこれだけになる）。
 */
export function fade<T extends AnimatableValue>(
  to: T,
  duration: number = DURATION.enter,
  callback?: AnimationCallback,
): T {
  'worklet'
  return withTiming(
    to,
    { duration, easing: EASE_OUT, reduceMotion: ReduceMotion.Never },
    callback,
  )
}
