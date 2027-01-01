import { describe, expect, it } from 'vitest'
import { committedSide, dragProgress, resistLift, tiltFor } from './swipe'

describe('committedSide', () => {
    it('110px を超えて引くと、その向きに決まる', () => {
        expect(committedSide(111, 0)).toBe(1)
        expect(committedSide(-111, 0)).toBe(-1)
        expect(committedSide(100, 0)).toBeNull()
    })

    it('短くても速く払えば決まる。戻す向きの速さでは決まらない', () => {
        expect(committedSide(40, 700)).toBe(1)
        expect(committedSide(-40, -700)).toBe(-1)
        expect(committedSide(40, -700)).toBeNull()
        expect(committedSide(20, 700)).toBeNull()
    })
})

describe('動きの量', () => {
    it('傾きはつかむ位置で向きが変わり、20度で止まる', () => {
        expect(tiltFor(100, 1)).toBeCloseTo(7)
        expect(tiltFor(100, -1)).toBeCloseTo(-7)
        expect(tiltFor(1000, 1)).toBe(20)
    })

    it('縦は90pxを超えず、次の紙は決まる距離で出きる', () => {
        expect(Math.abs(resistLift(10000))).toBeLessThanOrEqual(90)
        expect(dragProgress(-55)).toBeCloseTo(0.5)
        expect(dragProgress(500)).toBe(1)
    })
})
