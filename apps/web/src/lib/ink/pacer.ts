// 受け取った文字を、ペンで書く速さで見せるための配分。
// 受信が速いほど少し速く書き、受信が終わったら 400ms 以内に追いつく。

export const PEN = {
  /** 待たせていないときの速さ（字/秒） */
  baseRate: 28,
  /** たまった1字につき速くする量 */
  gain: 6,
  /** 受信中の上限（字/秒） */
  maxRate: 220,
  /** 速さを変えるときのなめらかさ(ms) */
  smoothingMs: 120,
  /** 受信が終わってから書き終えるまで(ms)。文字が現れる動きを足して 400ms に収める */
  finishMs: 220,
  /** 1コマに数える時間の上限(ms)。画面を離れて戻ったときに一気に進めない */
  maxFrameMs: 64,
} as const

export interface Pacer {
  /**
   * このコマで書く字数を返す。
   * @param backlog まだ書いていない字数
   * @param dtMs 前のコマからの時間
   * @param finishedForMs 受信が終わってからの時間。受信中は null
   */
  step(backlog: number, dtMs: number, finishedForMs: number | null): number
}

export function createPacer(): Pacer {
  let rate: number = PEN.baseRate
  let carry = 0

  return {
    step(backlog, dtMs, finishedForMs) {
      if (backlog <= 0) {
        rate = PEN.baseRate
        carry = 0
        return 0
      }
      if (finishedForMs !== null && finishedForMs >= PEN.finishMs) return backlog

      const dt = Math.min(Math.max(dtMs, 0), PEN.maxFrameMs)
      const target = Math.min(PEN.maxRate, PEN.baseRate + PEN.gain * backlog)
      rate += (target - rate) * (1 - Math.exp(-dt / PEN.smoothingMs))

      // 締め切りに間に合わない速さなら、上限を超えてでも上げる
      if (finishedForMs !== null) {
        const remaining = Math.max(PEN.finishMs - finishedForMs, 16)
        rate = Math.max(rate, (backlog / remaining) * 1000)
      }

      carry += (rate * dt) / 1000
      const count = Math.min(Math.floor(carry), backlog)
      carry -= count
      return count
    },
  }
}
