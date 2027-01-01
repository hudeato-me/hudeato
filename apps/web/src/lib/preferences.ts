import { useSyncExternalStore } from 'react'

// 端末ごとの好み。音の設定は use-tts と use-card-audio が持つ

const HAPTICS_KEY = 'hudeato:haptics'

const readHaptics = () => {
  try {
    return window.localStorage.getItem(HAPTICS_KEY) !== 'false'
  } catch {
    return true
  }
}

let haptics = typeof window === 'undefined' ? true : readHaptics()
const listeners = new Set<() => void>()

export const subscribeHaptics = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const isHapticsEnabled = () => haptics

export function setHapticsEnabled(next: boolean) {
  haptics = next
  try {
    window.localStorage.setItem(HAPTICS_KEY, String(next))
  } catch {
    // 保存できなくても、開いている間は効かせる
  }
  listeners.forEach((listener) => listener())
}

export const useHapticsEnabled = () =>
  useSyncExternalStore(subscribeHaptics, isHapticsEnabled, () => true)
