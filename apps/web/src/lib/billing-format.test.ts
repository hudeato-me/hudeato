import { describe, expect, it } from 'vitest'
import { formatPrice } from './billing-format'

describe('formatPrice', () => {
    it('円は小数を持たない', () => {
        expect(
            formatPrice({ priceAmount: 500, priceCurrency: 'jpy', recurringInterval: 'month' }),
        ).toBe('￥500 / 月')
    })

    it('ドルはセントから直す', () => {
        expect(
            formatPrice({ priceAmount: 450, priceCurrency: 'usd', recurringInterval: 'year' }),
        ).toBe('$4.50 / 年')
    })
})
