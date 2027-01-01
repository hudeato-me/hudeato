import { useEffect, useState } from 'react'

// 見本の文章を、AI から届くときと同じように少しずつ渡す。書く速さは InkText が決める

const CHUNK_MS = 110

/**
 * run が変わるたびに、fields を上から順に半分ずつ渡し直す。
 * delayMs は紙片が着くのを待つ時間。
 */
export function useDemoStream(run: number, fields: readonly string[], delayMs: number) {
  const [received, setReceived] = useState({ run, step: 0 })
  const total = fields.length * 2

  useEffect(() => {
    const timers = Array.from({ length: total }, (_, index) =>
      setTimeout(() => setReceived({ run, step: index + 1 }), delayMs + index * CHUNK_MS),
    )
    return () => timers.forEach(clearTimeout)
  }, [run, total, delayMs])

  const step = received.run === run ? received.step : 0
  const texts = fields.map((field, index) => {
    const halves = Math.min(Math.max(step - index * 2, 0), 2)
    return field.slice(0, Math.ceil((field.length * halves) / 2))
  })
  return { texts, isStreaming: step < total }
}
