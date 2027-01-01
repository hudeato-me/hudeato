import { describe, expect, it } from 'vitest'
import { arcPoint, clampToViewport, pickTarget } from './geometry'

const viewport = { width: 390, height: 800 }
const box = (top: number, height = 20) => ({ left: 10, top, width: 100, height })

describe('紙片の軌道', () => {
  it('両端は出発点と着地点で、途中は上にふくらむ', () => {
    const from = { x: 20, y: 600 }
    const to = { x: 200, y: 300 }
    expect(arcPoint(from, to, 0)).toEqual(from)
    expect(arcPoint(from, to, 1)).toEqual(to)
    expect(arcPoint(from, to, 0.5).y).toBeLessThan((from.y + to.y) / 2)
  })

  it('画面の外の着地点は端に寄せる', () => {
    expect(clampToViewport({ x: -100, y: 2000 }, viewport)).toEqual({ x: 24, y: 776 })
  })

  it('見えている候補を優先順に選ぶ', () => {
    const groups = [
      [{ value: 'item', box: box(2000) }],
      [{ value: 'shelf', box: box(700) }],
    ]
    expect(pickTarget(groups, viewport)).toEqual({ value: 'shelf', onScreen: true })
  })

  it('見えていなければ画面の外の最初の候補、大きさの無いものは除く', () => {
    const groups = [
      [{ value: 'hidden', box: { left: 0, top: 0, width: 0, height: 0 } }],
      [{ value: 'below', box: box(2000) }],
    ]
    expect(pickTarget(groups, viewport)).toEqual({ value: 'below', onScreen: false })
    expect(pickTarget([[]], viewport)).toBeNull()
  })
})
