import { useEffect, useSyncExternalStore } from 'react'

// 画面に重なっているもの（ダイアログ・シート・ドロワー）の管理。
// 一番手前のモーダルへ通知を移すことと、下の画面のショートカットを止めることに使う
const modals: HTMLDialogElement[] = []
const listeners = new Set<() => void>()
let otherOverlayCount = 0

const emit = () => listeners.forEach((listener) => listener())

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function registerModal(dialog: HTMLDialogElement): () => void {
  modals.push(dialog)
  emit()
  return () => {
    modals.splice(modals.indexOf(dialog), 1)
    emit()
  }
}

/** いまモーダルが開いているか（閉じ始めた面は含まない） */
export const hasOpenModal = () => modals.length > 0

export const subscribeOverlays = subscribe
export const topModal = () => modals[modals.length - 1] ?? null

export const hasOpenOverlay = () => modals.length > 0 || otherOverlayCount > 0

/** ネイティブの dialog を使わない重ね表示が、開いていることを知らせる。 */
export function useOverlayPresence(isOpen: boolean) {
  useEffect(() => {
    if (!isOpen) return
    otherOverlayCount += 1
    return () => {
      otherOverlayCount -= 1
    }
  }, [isOpen])
}

export function useTopModal(): HTMLDialogElement | null {
  return useSyncExternalStore(
    subscribe,
    () => modals[modals.length - 1] ?? null,
    () => null,
  )
}
