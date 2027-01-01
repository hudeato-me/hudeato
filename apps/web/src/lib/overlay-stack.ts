import { useSyncExternalStore } from 'react'

// 画面に重なっているモーダル（ダイアログ・シート・パレット）の管理。
// 一番手前のモーダルへ通知を移すことと、下の画面のショートカットを止めることに使う
const modals: HTMLDialogElement[] = []
const listeners = new Set<() => void>()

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

export function useTopModal(): HTMLDialogElement | null {
  return useSyncExternalStore(
    subscribe,
    () => modals[modals.length - 1] ?? null,
    () => null,
  )
}
