import { describe, expect, it } from 'vitest'
import { grab, positionWhileDragging, settleTarget } from './turn'

const spread = { width: 400, maxAngle: Math.PI }
const single = { width: 400, maxAngle: Math.PI / 2 }

describe('ページめくり', () => {
  it('左へ引くと次の紙、右へ引くと前の紙を動かす', () => {
    expect(grab(3, true, 10).sheet).toBe(3)
    expect(grab(3, false, 10).sheet).toBe(2)
    // めくれている途中で掴むと、向きに関わらず同じ紙
    expect(grab(3.4, true, 10).sheet).toBe(3)
    expect(grab(3.4, false, 10).sheet).toBe(3)
  })

  it('紙の端が指に付いてくる', () => {
    expect(positionWhileDragging(grab(2, true, 10), 400, spread)).toBeCloseTo(2.5)
    expect(positionWhileDragging(grab(2, true, 10), 800, spread)).toBeCloseTo(3)
    expect(positionWhileDragging(grab(2, true, 10), 400, single)).toBeCloseTo(3)
    expect(positionWhileDragging(grab(2, false, 10), -800, spread)).toBeCloseTo(1)
  })

  it('端の先は少ししか動かない', () => {
    const first = grab(0, false, 10)
    expect(first.sheet).toBeNull()
    expect(positionWhileDragging(first, -2000, spread)).toBeCloseTo(-0.06)
    expect(settleTarget(first, -0.06, -900, 10)).toBe(0)
    expect(grab(9, true, 10).sheet).toBeNull()
  })

  it('めくれている途中で同じ向きへ払うと、行き先が1枚進む', () => {
    expect(settleTarget(grab(2.4, true, 10, 3), 2.7, 900, 10)).toBe(4)
    expect(settleTarget(grab(2.6, false, 10, 2), 2.3, -900, 10)).toBe(1)
    // 逆向きに払えば戻る
    expect(settleTarget(grab(2.4, false, 10, 3), 2.2, -900, 10)).toBe(2)
  })

  it('半分を超えるか、速く払えばめくる', () => {
    const held = grab(2, true, 10)
    expect(settleTarget(held, 2.6, 0, 10)).toBe(3)
    expect(settleTarget(held, 2.4, 0, 10)).toBe(2)
    expect(settleTarget(held, 2.1, 900, 10)).toBe(3)
    expect(settleTarget(held, 2.9, -900, 10)).toBe(2)
  })
})
