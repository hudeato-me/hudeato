import { hideWord, showWord } from './hidden'

// 削除は、取り消せる間はサーバーに送らない。画面からは先に隠し、
// 「取り消す」の知らせが消えたら送る

/** 知らせが消えないままでも、ここで必ず送る */
export const UNDO_LIMIT_MS = 30_000

interface Pending {
  wordIds: string[]
  send: () => Promise<void>
  timer: ReturnType<typeof setTimeout>
}

const pending = new Map<string, Pending>()
let groupCount = 0

const commit = async (key: string) => {
  const entry = pending.get(key)
  if (!entry) return
  pending.delete(key)
  clearTimeout(entry.timer)
  try {
    await entry.send()
  } finally {
    // 成功すればキャッシュから消えたあと、失敗すれば元の場所に戻る
    entry.wordIds.forEach(showWord)
  }
}

export interface ScheduledDeletion {
  /** 取り消す。もう送ったあとなら false */
  undo: () => boolean
  /** 待たずに送る */
  commit: () => Promise<void>
}

const schedule = (
  key: string,
  wordIds: string[],
  send: () => Promise<void>,
  delayMs: number,
): ScheduledDeletion => {
  const previous = pending.get(key)
  if (previous) clearTimeout(previous.timer)
  wordIds.forEach(hideWord)
  pending.set(key, { wordIds, send, timer: setTimeout(() => void commit(key), delayMs) })

  return {
    commit: () => commit(key),
    undo: () => {
      const entry = pending.get(key)
      if (!entry) return false
      clearTimeout(entry.timer)
      pending.delete(key)
      entry.wordIds.forEach(showWord)
      return true
    },
  }
}

export const scheduleDeletion = (
  wordId: string,
  send: () => Promise<void>,
  delayMs = UNDO_LIMIT_MS,
) => schedule(wordId, [wordId], send, delayMs)

/** 複数の言葉をまとめて消す。取り消しも送信も1回で扱う */
export const scheduleGroupDeletion = (
  wordIds: string[],
  send: () => Promise<void>,
  delayMs = UNDO_LIMIT_MS,
) => schedule(`group:${++groupCount}`, wordIds, send, delayMs)

/** 画面を離れる・ログアウトする前に、待っている削除をすべて送る */
export const flushDeletions = () => Promise.allSettled([...pending.keys()].map(commit))

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flushDeletions())
}
