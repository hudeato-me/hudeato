// 集める画面の書きかけ。アプリを閉じても残るように、端末にも書く。
import AsyncStorage from '@react-native-async-storage/async-storage'
import { captureDraftKey } from '~/lib/query-client'

export type WrittenDraft = { text: string; source: string | null }

export function createCaptureDraft(userId: string) {
  const storageKey = captureDraftKey(userId)
  let current: WrittenDraft | null = null
  let isChanged = false
  let isStopped = false

  const ready = AsyncStorage.getItem(storageKey)
    .then((stored) => {
      if (stored && !isChanged) current = JSON.parse(stored) as WrittenDraft
    })
    .catch(() => {})

  return {
    ready,
    get: () => current,
    set(draft: WrittenDraft | null) {
      isChanged = true
      current = draft?.text.trim() ? draft : null
      if (isStopped) return
      const write = current
        ? AsyncStorage.setItem(storageKey, JSON.stringify(current))
        : AsyncStorage.removeItem(storageKey)
      void write.catch(() => {})
    },
    /** これ以降は端末に書かない */
    stop() {
      isStopped = true
    },
  }
}
