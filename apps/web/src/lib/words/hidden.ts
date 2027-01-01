import { useSyncExternalStore } from 'react'

// 削除を取り消せる間、その言葉はサーバーに残っている。取り直しても現れないように隠す

let hidden: ReadonlySet<string> = new Set()
const listeners = new Set<() => void>()

const update = (next: Set<string>) => {
  hidden = next
  listeners.forEach((listener) => listener())
}

export const hideWord = (wordId: string) => update(new Set(hidden).add(wordId))

export const showWord = (wordId: string) => {
  if (!hidden.has(wordId)) return
  const next = new Set(hidden)
  next.delete(wordId)
  update(next)
}

export const isHiddenWord = (wordId: string) => hidden.has(wordId)

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

const EMPTY: ReadonlySet<string> = new Set()

export const useHiddenWords = () =>
  useSyncExternalStore(
    subscribe,
    () => hidden,
    () => EMPTY,
  )
