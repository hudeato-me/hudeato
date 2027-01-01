import { describe, expect, it } from 'vitest'
import { layoutCascade, nearestInDirection, nearestToPoint, type Placement } from './layout'

const measure = (text: string) => [...text].length * 0.9
const wordsOf = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `w${i}`, text: i % 2 ? '木漏れ日' : `word${i}` }))

const overlaps = (a: Placement, b: Placement) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('言葉の配置', () => {
  it('重ならず、紙からはみ出さない', () => {
    const { placements, overflow } = layoutCascade(wordsOf(300), { width: 800, height: 560, measure })
    expect(placements.length + overflow).toBe(300)
    for (const [index, p] of placements.entries()) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x + p.width).toBeLessThanOrEqual(800)
      expect(p.y + p.height).toBeLessThanOrEqual(560)
      expect(placements.slice(index + 1).some((other) => overlaps(p, other))).toBe(false)
    }
  })

  it('日本語の短い言葉は縦書き、新しい言葉ほど大きい', () => {
    const { placements } = layoutCascade(wordsOf(40), { width: 800, height: 560, measure })
    expect(placements.find((p) => p.id === 'w1')?.vertical).toBe(true)
    expect(placements.find((p) => p.id === 'w0')?.vertical).toBe(false)
    expect(placements[0].size).toBeGreaterThan(placements[placements.length - 1].size)
  })

  it('言葉が増えても、置いてある言葉は動かさない', () => {
    const words = wordsOf(12)
    const first = layoutCascade(words, { width: 800, height: 560, measure })
    const next = layoutCascade([{ id: 'new', text: '花筏' }, ...words], {
      width: 800,
      height: 560,
      measure,
      previous: first,
    })
    for (const old of first.placements) {
      expect(next.placements.find((p) => p.id === old.id)).toEqual(old)
    }
    expect(next.placements.some((p) => p.id === 'new')).toBe(true)
  })

  it('紙に収まらない長い言葉は省略する', () => {
    const text = 'pneumonoultramicroscopicsilicovolcanoconiosis'
    const [only] = layoutCascade([{ id: 'a', text }], { width: 300, height: 300, measure }).placements
    expect(only.label.endsWith('…')).toBe(true)
    expect(only.width).toBeLessThanOrEqual(300)
  })

  it('矢印の向きの隣と、指した位置の近くを選べる', () => {
    const box = (id: string, x: number, y: number): Placement => ({
      id,
      label: id,
      x,
      y,
      width: 40,
      height: 20,
      size: 15,
      vertical: false,
    })
    const placements = [box('a', 100, 100), box('b', 200, 104), box('c', 100, 200)]
    expect(nearestInDirection(placements, 'a', 'right')).toBe('b')
    expect(nearestInDirection(placements, 'a', 'down')).toBe('c')
    expect(nearestInDirection(placements, 'a', 'left')).toBeUndefined()
    expect(nearestToPoint(placements, 150, 110)?.id).toBe('a')
    expect(nearestToPoint(placements, 400, 400)).toBeUndefined()
  })
})
