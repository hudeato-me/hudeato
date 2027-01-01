import { useCallback, useSyncExternalStore } from 'react'

/**
 * React の外に置く小さな状態。購読する側は selector で必要な部分だけを取り出すので、
 * 生成途中の文字のように細かく変わる値で、画面全体を描き直さずに済む。
 */
export type Store<T> = {
  get: () => T
  set: (update: (current: T) => T) => void
  subscribe: (listener: () => void) => () => void
}

export function createStore<T>(initial: T): Store<T> {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set: (update) => {
      const next = update(state)
      if (next === state) return
      state = next
      listeners.forEach((listener) => listener())
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** selector は、中身が変わらない限り同じ値を返すこと。 */
export function useStore<T, S>(store: Store<T>, selector: (state: T) => S): S {
  const getSnapshot = useCallback(() => selector(store.get()), [store, selector])
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot)
}
