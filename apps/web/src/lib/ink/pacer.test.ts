import { describe, expect, it } from 'vitest'
import { createPacer, PEN } from './pacer'

const FRAME = 16

describe('ペンの速さ', () => {
  it('受信が追いつく速さでは、たまりが小さいまま書き続ける', () => {
    const pacer = createPacer()
    let received = 0
    let shown = 0
    let worst = 0
    // 30字/秒で5秒受信する
    for (let time = 0; time < 5000; time += FRAME) {
      received = Math.floor((time * 30) / 1000)
      shown += pacer.step(received - shown, FRAME, null)
      worst = Math.max(worst, received - shown)
    }
    expect(worst).toBeLessThanOrEqual(6)
  })

  it('受信が終わったら、大量にたまっていても締め切りまでに書き終える', () => {
    for (const total of [1, 40, 300, 2000]) {
      const pacer = createPacer()
      let shown = 0
      let time = 0
      while (shown < total) {
        shown += pacer.step(total - shown, FRAME, time)
        time += FRAME
      }
      expect(time).toBeLessThanOrEqual(PEN.finishMs + FRAME * 2)
    }
  })

  it('一度に全部は出さない', () => {
    const pacer = createPacer()
    expect(pacer.step(300, FRAME, null)).toBeLessThan(10)
  })

  it('長く止まっていたコマは、上限の時間だけ進める', () => {
    const pacer = createPacer()
    expect(pacer.step(300, 10_000, null)).toBeLessThanOrEqual(
      Math.ceil((PEN.maxRate * PEN.maxFrameMs) / 1000),
    )
  })
})
