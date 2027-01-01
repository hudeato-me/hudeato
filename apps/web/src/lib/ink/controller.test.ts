import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createInkController, type InkClock, type InkTarget } from './controller'
import { commonPrefixLength, graphemes } from './graphemes'

const fakeClock = () => {
  let time = 0
  let queue: Array<(time: number) => void> = []
  const clock: InkClock = {
    request: (callback) => queue.push(callback),
    cancel: () => (queue = []),
    now: () => time,
  }
  const advance = (ms: number) => {
    for (let passed = 0; passed < ms; passed += 16) {
      time += 16
      const callbacks = queue
      queue = []
      callbacks.forEach((callback) => callback(time))
      vi.advanceTimersByTime(16)
    }
  }
  return { clock, advance }
}

const target = (text: string, id?: string): InkTarget => ({
  node: () => null,
  id,
  characters: graphemes(text),
  length: graphemes(text).length,
  shown: 0,
  dark: 0,
  text,
  draw: () => {},
})

describe('InkController', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('前の欄を書き終えてから次の欄を書く', () => {
    const { clock, advance } = fakeClock()
    const ink = createInkController({ streaming: true, clock })
    const meaning = target('あ'.repeat(200))
    const example = target('い'.repeat(20))
    ink.add(meaning)
    ink.add(example)
    advance(200)
    expect(meaning.shown).toBeGreaterThan(0)
    expect(example.shown).toBe(0)
  })

  it('受信が終わったら 400ms 以内に全部を見せ、書き終える', () => {
    const { clock, advance } = fakeClock()
    const ink = createInkController({ streaming: true, clock })
    const field = target('長い意味'.repeat(60))
    ink.add(field)
    advance(100)
    ink.setStreaming(false)
    advance(400)
    expect(field.shown).toBe(field.length)
    expect(ink.isInking()).toBe(false)
  })

  it('書き終えた内容に後から現れた欄は、動かさない', () => {
    const { clock } = fakeClock()
    const ink = createInkController({ clock })
    const field = target('保存済みの意味')
    ink.add(field)
    expect(field.shown).toBe(field.length)
    expect(ink.isInking()).toBe(false)
  })

  it('動きを減らす設定では、届いたらすぐ見せる', () => {
    const { clock } = fakeClock()
    const ink = createInkController({ streaming: true, instant: () => true, clock })
    const field = target('届いた意味')
    ink.add(field)
    expect(field.shown).toBe(field.length)
  })

  it('作り直された欄は、書いた所から続ける', () => {
    const { clock, advance } = fakeClock()
    const ink = createInkController({ streaming: true, clock })
    const first = target('静かな朝の光', 'meaning')
    const remove = ink.add(first)
    advance(150)
    const written = first.shown
    expect(written).toBeGreaterThan(0)
    remove()
    const again = target('静かな朝の光', 'meaning')
    ink.add(again)
    expect(again.shown).toBe(written)
  })

  it('作り直された欄の文章が違えば、違う所から書く', () => {
    const { clock, advance } = fakeClock()
    const ink = createInkController({ streaming: true, clock })
    const first = target('静かな朝', 'meaning')
    const remove = ink.add(first)
    advance(500)
    remove()
    const again = target('静かな夜', 'meaning')
    ink.add(again)
    expect(again.shown).toBe(3)
  })

  it('字の分け方は、結合した字を割らない', () => {
    expect(graphemes('か\u3099き')).toHaveLength(2)
    expect(commonPrefixLength(graphemes('静かな'), graphemes('静かだ'))).toBe(2)
  })
})
