import { commonPrefixLength } from './graphemes'
import { createPacer } from './pacer'

// 1本のペンが、登録された欄を画面の並び順に書いていく。
// コマごとに React を描き直さず、各欄が自分の DOM に「ここまで書いた」を反映する。

export interface InkTarget {
  /** 並び順を決める要素 */
  node: () => Node | null
  /** 書くべき字数 */
  length: number
  /** 書き終えた字数 */
  shown: number
  /** 先頭から何字を、濃い墨で見せ終えたか。ここより前は二度と薄くしない */
  dark: number
  /** 欄の名前。部品が作り直されても、書いた所まで覚えておく */
  id?: string
  /** いま書いている文章（作り直された欄が、同じ文章かを見分ける） */
  characters: readonly string[]
  /** 読み上げに使う全文 */
  text: string
  /** shown を画面に反映する */
  draw: () => void
}

export interface InkClock {
  request: (callback: (time: number) => void) => number
  cancel: (handle: number) => void
  now: () => number
}

const browserClock: InkClock = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
  now: () => performance.now(),
}

export interface InkControllerOptions {
  /** 作る時点で受信中か */
  streaming?: boolean
  /** 受信が終わっていても、最初の内容を書いて見せる */
  writeOnMount?: boolean
  /** 1字ずつ書かず、届いたらすぐ見せる（動きを減らす設定） */
  instant?: () => boolean
  /** 書き終えてから、最後の字が現れきるまで(ms) */
  settleDelayMs?: number
  clock?: InkClock
}

export function createInkController({
  streaming = false,
  writeOnMount = false,
  instant = () => false,
  settleDelayMs = 160,
  clock = browserClock,
}: InkControllerOptions = {}) {
  const targets: InkTarget[] = []
  // 画面から外れた欄が、どこまで書いていたか
  const memory = new Map<string, { characters: readonly string[]; shown: number; dark: number }>()
  const listeners = new Set<() => void>()
  const pacer = createPacer()
  let isStreaming = streaming
  // 書いている（または書く予定がある）間は true。その間だけ1字ずつの要素を描く
  let isInking = streaming || writeOnMount
  let finishedAt: number | null = null
  let frame: number | null = null
  let lastTime: number | null = null
  let settleTimer: ReturnType<typeof setTimeout> | undefined

  const backlog = () =>
    targets.reduce((sum, target) => sum + Math.max(target.length - target.shown, 0), 0)

  const ordered = () =>
    [...targets].sort((a, b) => {
      const first = a.node()
      const second = b.node()
      if (!first || !second) return 0
      return first.compareDocumentPosition(second) & 4 ? -1 : 1
    })

  const setInking = (value: boolean) => {
    if (value === isInking) return
    isInking = value
    listeners.forEach((listener) => listener())
  }

  const settleIfDone = () => {
    clearTimeout(settleTimer)
    if (isStreaming || !isInking || backlog() > 0) return
    settleTimer = setTimeout(() => {
      finishedAt = null
      setInking(false)
    }, settleDelayMs)
  }

  const tick = (time: number) => {
    frame = null
    const dt = lastTime === null ? 16 : time - lastTime
    lastTime = time
    let count = pacer.step(backlog(), dt, finishedAt === null ? null : clock.now() - finishedAt)
    for (const target of ordered()) {
      if (count <= 0) break
      const take = Math.min(count, target.length - target.shown)
      if (take <= 0) continue
      target.shown += take
      count -= take
      target.draw()
    }
    if (backlog() > 0) {
      frame = clock.request(tick)
    } else {
      lastTime = null
      settleIfDone()
    }
  }

  /** 内容が変わったら呼ぶ */
  const wake = () => {
    if (!isInking) return
    clearTimeout(settleTimer)
    if (instant()) {
      for (const target of targets) {
        target.shown = target.length
        target.draw()
      }
      settleIfDone()
    } else if (backlog() > 0) {
      frame ??= clock.request(tick)
    } else {
      settleIfDone()
    }
  }

  return {
    add(target: InkTarget) {
      // 書いていないときに現れた欄は、はじめから書き終えている
      const before = target.id === undefined ? undefined : memory.get(target.id)
      if (!isInking) {
        target.shown = target.dark = target.length
      } else if (before) {
        const same = commonPrefixLength(before.characters, target.characters)
        target.shown = Math.max(target.shown, Math.min(before.shown, same))
        // 一度見せた字は、書き直さずに濃いまま出す
        target.dark = Math.max(target.dark, Math.min(before.dark, same))
      }
      targets.push(target)
      wake()
      return () => {
        const index = targets.indexOf(target)
        if (index >= 0) targets.splice(index, 1)
        if (target.id !== undefined) {
          const { characters, shown, dark } = target
          memory.set(target.id, { characters, shown, dark })
        }
        settleIfDone()
      }
    },
    /** 登録済みの欄の内容が変わった */
    update(target: InkTarget) {
      if (!isInking) target.shown = target.dark = target.length
      wake()
    },
    setStreaming(value: boolean) {
      if (value === isStreaming) return
      isStreaming = value
      finishedAt = value ? null : clock.now()
      if (value) setInking(true)
      wake()
    },
    isInking: () => isInking,
    /** 画面の並び順の全文 */
    text: () =>
      ordered()
        .map((target) => target.text)
        .filter(Boolean)
        .join('\n'),
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** 画面から外れるとき */
    stop() {
      if (frame !== null) clock.cancel(frame)
      frame = null
      lastTime = null
      clearTimeout(settleTimer)
    },
    wake,
  }
}

export type InkController = ReturnType<typeof createInkController>
