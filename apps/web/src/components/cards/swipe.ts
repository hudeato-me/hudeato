// 単語帳のスワイプの数値と判定

/** これより横に引いて離すと、その向きに決まる(px) */
export const COMMIT_DISTANCE = 110
/** 短くても、これより速く払えば決まる(px/s) */
export const COMMIT_VELOCITY = 600
const FLICK_MIN_DISTANCE = 30
/** ボタンやキーで送るときに与える速さ(px/s) */
export const BUTTON_VELOCITY = 900
const TILT_PER_PX = 0.07
const MAX_TILT = 20
const MAX_LIFT = 90

/** 右が「覚えた」(1)、左が「まだ」(-1) */
export type Side = 1 | -1

/** 指を離した位置と速さから、決まる向き。決まらなければ null */
export function committedSide(x: number, velocity: number): Side | null {
    const side = x > 0 ? 1 : -1
    if (Math.abs(x) > COMMIT_DISTANCE) return side
    const isFlick = Math.abs(velocity) > COMMIT_VELOCITY && Math.sign(velocity) === side
    return isFlick && Math.abs(x) > FLICK_MIN_DISTANCE ? side : null
}

/** 引いた距離に応じた傾き。下半分をつかんだら逆に傾く */
export const tiltFor = (x: number, grip: 1 | -1) =>
    Math.max(-MAX_TILT, Math.min(MAX_TILT, x * TILT_PER_PX)) * grip

/** 縦は重くして、行き過ぎないようにする */
export const resistLift = (y: number) => Math.tanh(y / MAX_LIFT / 2) * MAX_LIFT

/** 次の紙がせり上がる割合（0〜1） */
export const dragProgress = (x: number) => Math.min(Math.abs(x) / COMMIT_DISTANCE, 1)
