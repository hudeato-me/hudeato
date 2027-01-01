// 紙片の軌道と着地先の選び方。DOM に触れない計算だけを置く

export interface Point {
  x: number
  y: number
}

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

export interface Viewport {
  width: number
  height: number
}

// 弧のふくらみ（距離に対する割合と上限）
const ARC_RATIO = 0.35
const ARC_MAX = 120
const EDGE_MARGIN = 24

/** 大きさがあり、中心が画面の中にある */
export function isOnScreen(box: Box, viewport: Viewport): boolean {
  if (box.width <= 0 || box.height <= 0) return false
  const x = box.left + box.width / 2
  const y = box.top + box.height / 2
  return x >= 0 && x <= viewport.width && y >= 0 && y <= viewport.height
}

/** 画面の外の着地先は、その方向の端に寄せる */
export const clampToViewport = (point: Point, viewport: Viewport): Point => ({
  x: Math.min(Math.max(point.x, EDGE_MARGIN), viewport.width - EDGE_MARGIN),
  y: Math.min(Math.max(point.y, EDGE_MARGIN), viewport.height - EDGE_MARGIN),
})

/** 上にふくらむ一筆の弧の、進み t（0〜1。ばねのはみ出しはそのまま伸ばす）の位置 */
export function arcPoint(from: Point, to: Point, t: number): Point {
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  const control = {
    x: (from.x + to.x) / 2,
    y: Math.min(from.y, to.y) - Math.min(ARC_MAX, distance * ARC_RATIO),
  }
  const inverse = 1 - t
  return {
    x: inverse * inverse * from.x + 2 * inverse * t * control.x + t * t * to.x,
    y: inverse * inverse * from.y + 2 * inverse * t * control.y + t * t * to.y,
  }
}

export interface Candidate<T> {
  value: T
  box: Box
}

/**
 * 着地先を選ぶ。groups は優先順（id ごと）。
 * 画面に見えている最初の候補を採り、無ければ画面の外の最初の候補（端へ向かう）。
 */
export function pickTarget<T>(
  groups: Array<Array<Candidate<T>>>,
  viewport: Viewport,
): { value: T; onScreen: boolean } | null {
  for (const group of groups) {
    const visible = group.find((candidate) => isOnScreen(candidate.box, viewport))
    if (visible) return { value: visible.value, onScreen: true }
  }
  for (const group of groups) {
    // 大きさの無い要素（隠れている側のナビなど）は向かえない
    const placed = group.find((candidate) => candidate.box.width > 0 && candidate.box.height > 0)
    if (placed) return { value: placed.value, onScreen: false }
  }
  return null
}
