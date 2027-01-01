// 本のページをめくる計算。位置 p は小数で、整数なら開いて止まっている見開き、
// 小数部分は紙1枚がめくれている途中を表す

export interface TurnGeometry {
  /** 紙1枚の幅(px) */
  width: number
  /** めくり切ったときの角度(rad)。見開きは π、1ページ表示は π/2 */
  maxAngle: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

// 端の先はこの量までしか動かない
const RUBBER_LIMIT = 0.06
// これより速く払えば、半分まで来ていなくてもその向きへめくる(px/s)
const FLICK_VELOCITY = 400

export interface Grab {
  /** 指を置いたときの位置 */
  from: number
  /** めくれている途中で掴んだときの行き先 */
  heading?: number
  /** 動かしている紙。端の先を引いたときは null */
  sheet: number | null
}

/** 指を置いて横に動き出した向きから、動かす紙を決める。途中で掴めば、その紙の続き */
export function grab(from: number, movingLeft: boolean, count: number, heading?: number): Grab {
  const sheet = movingLeft ? Math.floor(from + 1e-6) : Math.ceil(from - 1e-6) - 1
  return { from, heading, sheet: sheet >= 0 && sheet <= count - 2 ? sheet : null }
}

/** 指が左へ dragged(px) 動いたときの位置。紙の端が指に付いてくる */
export function positionWhileDragging(
  { from, sheet }: Grab,
  dragged: number,
  { width, maxAngle }: TurnGeometry,
) {
  if (sheet === null) return from + clamp((dragged / width) * 0.12, -RUBBER_LIMIT, RUBBER_LIMIT)
  const startAngle = clamp(from - sheet, 0, 1) * maxAngle
  const cosine = clamp(Math.cos(startAngle) - dragged / width, Math.cos(maxAngle), 1)
  return sheet + Math.acos(cosine) / maxAngle
}

/** 指を離したときに落ち着くページ。velocity は左向きが正(px/s) */
export function settleTarget(
  { from, sheet, heading }: Grab,
  position: number,
  velocity: number,
  count: number,
) {
  if (sheet === null) return clamp(Math.round(from), 0, count - 1)
  if (Math.abs(velocity) > FLICK_VELOCITY) {
    const forward = velocity > 0
    // 続けて払った分は、行き先の先へ積む。1回ごとに1枚ずつ進む
    if (heading !== undefined && (forward ? heading > from : heading < from)) {
      return clamp(heading + (forward ? 1 : -1), 0, count - 1)
    }
    return forward ? sheet + 1 : sheet
  }
  return sheet + (position - sheet > 0.5 ? 1 : 0)
}
