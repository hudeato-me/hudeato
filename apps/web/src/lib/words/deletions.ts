import { hideWord, showWord } from './hidden'

// 削除は、取り消せる間はサーバーに送らない。画面からは先に隠し、
// 「取り消す」の知らせが消えたら送る

/** 知らせが消えないままでも、ここで必ず送る */
export const UNDO_LIMIT_MS = 30_000

interface Pending {
  send: () => Promise<void>
  timer: ReturnType<typeof setTimeout>
}

const pending = new Map<string, Pending>()

const commit = async (wordId: string) => {
  const entry = pending.get(wordId)
  if (!entry) return
  pending.delete(wordId)
  clearTimeout(entry.timer)
  try {
    await entry.send()
  } finally {
    // 成功すればキャッシュから消えたあと、失敗すれば元の場所に戻る
    showWord(wordId)
  }
}

export interface ScheduledDeletion {
  /** 取り消す。もう送ったあとなら false */
  undo: () => boolean
  /** 待たずに送る */
  commit: () => Promise<void>
}

export function scheduleDeletion(
  wordId: string,
  send: () => Promise<void>,
  delayMs = UNDO_LIMIT_MS,
): ScheduledDeletion {
  const previous = pending.get(wordId)
  if (previous) clearTimeout(previous.timer)
  hideWord(wordId)
  pending.set(wordId, { send, timer: setTimeout(() => void commit(wordId), delayMs) })

  return {
    commit: () => commit(wordId),
    undo: () => {
      const entry = pending.get(wordId)
      if (!entry) return false
      clearTimeout(entry.timer)
      pending.delete(wordId)
      showWord(wordId)
      return true
    },
  }
}

/** 画面を離れる・ログアウトする前に、待っている削除をすべて送る */
export const flushDeletions = () => Promise.allSettled([...pending.keys()].map(commit))

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flushDeletions())
}
