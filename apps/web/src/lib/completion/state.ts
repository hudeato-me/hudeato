import type {
  CompletionStreamEvent,
  LimitExceededError,
  PartialGeneratedMeaning,
  WordMeaningDetail,
} from '@hudeato/schema'

// AI が言葉を書いている間の状態。SSE のイベントを順に当てて進める

export type CompletionPhase =
  /** 送信して、保存の知らせを待っている */
  | 'saving'
  /** 生成中。meanings が届くたびに伸びる */
  | 'writing'
  /** 保存まで終わった */
  | 'done'
  /** 裏側で続いている（再試行・切断）。完了は取り直しで拾う */
  | 'handedOff'
  /** 保存はできたが、AI の上限で補完しなかった */
  | 'limited'
  /** 保存はできたが、補完に失敗した */
  | 'failed'
  /** 保存できなかった */
  | 'rejected'

export interface CompletionEntry {
  /** 登録なら仮の id、再補完なら言葉の id */
  key: string
  setId: string
  /** 保存されるまで null */
  wordId: string | null
  text: string
  phase: CompletionPhase
  /** 途中の意味。done のあとは保存された行と同じ中身 */
  meanings: PartialGeneratedMeaning[]
  /** done で届いた、保存後の行 */
  saved: WordMeaningDetail[] | null
  error: string | null
  /** 保存できなかった理由が上限のとき */
  limit: LimitExceededError | null
}

export const isWriting = (entry: CompletionEntry | undefined) =>
  entry?.phase === 'saving' || entry?.phase === 'writing'

export function createEntry(
  init: Pick<CompletionEntry, 'key' | 'setId' | 'wordId' | 'text'>,
): CompletionEntry {
  return { ...init, phase: 'saving', meanings: [], saved: null, error: null, limit: null }
}

// 保存される文章は前後の空白が落ちる。途中の姿もそろえて、書き終わりに字がずれないようにする
const trimFields = (meaning: PartialGeneratedMeaning): PartialGeneratedMeaning =>
  Object.fromEntries(
    Object.entries(meaning).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]),
  )

export function applyEvent(entry: CompletionEntry, event: CompletionStreamEvent): CompletionEntry {
  switch (event.type) {
    case 'created':
      return { ...entry, wordId: event.wordId, phase: 'writing' }
    case 'partial':
      return { ...entry, phase: 'writing', meanings: event.meanings.map(trimFields) }
    case 'done':
      return { ...entry, phase: 'done', meanings: event.meanings, saved: event.meanings, error: null }
    case 'error': {
      const phase = event.limit ? 'limited' : event.retrying ? 'handedOff' : 'failed'
      return { ...entry, phase, error: event.message }
    }
  }
}

/** 終わりの知らせ（done か error）が無いままストリームが切れた */
export function applyDisconnect(entry: CompletionEntry): CompletionEntry {
  return isWriting(entry) ? { ...entry, phase: 'handedOff' } : entry
}
