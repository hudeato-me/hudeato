import { useEffect, useSyncExternalStore } from 'react'

// 詳細を置く場所は1つ。画面が2ペインで持つと知らせたら、共通のシートは出さない

let claims = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function useClaimWordPanel(isClaiming: boolean) {
  useEffect(() => {
    if (!isClaiming) return
    claims++
    emit()
    return () => {
      claims--
      emit()
    }
  }, [isClaiming])
}

export const useIsWordPanelClaimed = () =>
  useSyncExternalStore(
    subscribe,
    () => claims > 0,
    () => false,
  )
