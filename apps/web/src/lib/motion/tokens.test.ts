import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DURATION, EASE_BRUSH, EASE_IN, EASE_OUT, EASE_SHEET } from './tokens'

const css = readFileSync(new URL('../../styles/app.css', import.meta.url), 'utf8')

const cssValue = (name: string) => css.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim()

describe('CSS と JS の動きの値', () => {
  it('曲線が一致する', () => {
    const curves = { out: EASE_OUT, in: EASE_IN, brush: EASE_BRUSH, sheet: EASE_SHEET }
    for (const [name, curve] of Object.entries(curves)) {
      expect(cssValue(`--ease-${name}`), name).toBe(`cubic-bezier(${curve.join(', ')})`)
    }
  })

  it('時間が一致する', () => {
    const names = [
      'enter',
      'exit',
      'fade',
      'brush',
      'check',
      'ink',
      'sink',
      'wait',
      'toastEnter',
      'toastExit',
    ] as const
    for (const name of names) {
      const property = `--motion-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`
      expect(cssValue(property), name).toBe(`${Math.round(DURATION[name] * 1000)}ms`)
    }
  })

  it('退出は出現より短い', () => {
    expect(DURATION.exit).toBeLessThan(DURATION.enter)
    expect(DURATION.toastExit).toBeLessThan(DURATION.toastEnter)
  })
})
