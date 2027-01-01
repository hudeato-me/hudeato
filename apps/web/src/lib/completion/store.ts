import type {
  CompletionStreamEvent,
  WordListItem,
  WordMutationRequest,
  WordRecompleteRequest,
} from '@hudeato/schema'
import type { QueryClient } from '@tanstack/react-query'
import { limitOf, toApiError } from '~/lib/api-error'
import {
  findCachedWord,
  insertWord,
  invalidateWordCounts,
  patchDetailMeanings,
  patchWord,
  patchWordDetail,
  removeWordFromCache,
} from '~/lib/words/cache'
import { wordKeys } from '~/lib/words/keys'
import { createTempWordId, rememberRenderKey } from '~/lib/words/word-keys'
import { readCompletionEvents } from './read-events'
import { applyDisconnect, applyEvent, createEntry, isWriting, type CompletionEntry } from './state'

// 登録と補完のストリームを画面の外で持つ。入力のシートが閉じても読み続け、
// どの画面からでも同じ言葉の書きかけを購読できる

export interface CompletionApi {
  postWord(setId: string, body: WordMutationRequest, signal: AbortSignal): Promise<Response>
  postComplete(
    setId: string,
    wordId: string,
    body: WordRecompleteRequest,
    signal: AbortSignal,
  ): Promise<Response>
  lookup(setId: string, text: string): Promise<{ existing: { id: string } | null }>
}

export interface CollectInput {
  setId: string
  text: string
  locationLabel?: string | null
  imageKey?: string | null
  /** 手で入れた意味。空欄は AI が埋める */
  meanings?: WordMutationRequest['meanings']
  /** 補完への指示 */
  completionPrompt?: string | null
  /** false なら AI を使わず保存だけする */
  autoComplete?: boolean
}

export interface CompletionHandle {
  /** useCompletion と紙片の着地先に使う鍵。登録なら仮の id */
  key: string
  /** 保存された言葉の id。保存できなければ null */
  saved: Promise<string | null>
  /** ストリームが終わったときの状態 */
  finished: Promise<CompletionEntry>
}

// 覚えておく件数。古い完了分から捨てる
const MAX_ENTRIES = 50

/** reset で忘れた分の結果 */
const abandoned = (key: string, setId: string, text: string): CompletionEntry => ({
  ...createEntry({ key, setId, wordId: null, text }),
  phase: 'handedOff',
})

export function createCompletionStore(queryClient: QueryClient, api: CompletionApi) {
  const entries = new Map<string, CompletionEntry>()
  // 言葉の id から鍵を引く
  const keyByWordId = new Map<string, string>()
  const listeners = new Set<() => void>()
  // reset のたびに作り直す。古い読み取りの結果は捨てる
  let abort = new AbortController()

  const emit = () => listeners.forEach((listener) => listener())

  const get = (keyOrWordId: string): CompletionEntry | undefined =>
    entries.get(keyByWordId.get(keyOrWordId) ?? keyOrWordId)

  const put = (entry: CompletionEntry) => {
    entries.set(entry.key, entry)
    if (entry.wordId) keyByWordId.set(entry.wordId, entry.key)
    for (const [key, old] of entries) {
      if (entries.size <= MAX_ENTRIES) break
      if (!isWriting(old)) entries.delete(key)
    }
    emit()
    return entry
  }

  // 進行中の取り直しが、足した言葉を古い内容で上書きしないように止める
  const cancelRefetch = (setId: string) =>
    queryClient.cancelQueries({
      queryKey: wordKeys.lists(setId),
      predicate: (query) => query.state.data !== undefined,
    })

  // イベント1件の結果を、一覧と詳細のキャッシュにも反映する
  const reflect = (entry: CompletionEntry, event: CompletionStreamEvent) => {
    const { setId, wordId } = entry
    if (!wordId) return
    if (event.type === 'done') {
      patchWord(queryClient, setId, wordId, {
        completionStatus: 'done',
        meanings: event.meanings.map(({ meaning, partOfSpeech }) => ({ meaning, partOfSpeech })),
      })
      patchDetailMeanings(queryClient, wordId, event.meanings)
      invalidateWordCounts(queryClient, setId)
    } else if (event.type === 'error' && !event.retrying) {
      // 上限で補完しなかった言葉は、そのまま保存済みになる
      const completionStatus = event.limit ? 'done' : 'failed'
      patchWord(queryClient, setId, wordId, { completionStatus })
      patchWordDetail(queryClient, wordId, { completionStatus })
    }
  }

  // ストリームを最後まで読み、状態を進める
  const read = async (key: string, res: Response, onCreated?: (wordId: string) => void) => {
    try {
      for await (const event of readCompletionEvents(res)) {
        const current = entries.get(key)
        if (!current) return
        const entry = put(applyEvent(current, event))
        if (event.type === 'created') onCreated?.(event.wordId)
        reflect(entry, event)
      }
    } catch {
      // 切れたら下で取り直しに引き継ぐ
    }
    const last = entries.get(key)
    if (!last || !isWriting(last)) return
    put(applyDisconnect(last))
    // 詳細を見ている画面は、取り直して状態を確かめる
    if (last.wordId) void queryClient.invalidateQueries({ queryKey: wordKeys.single(last.wordId) })
  }

  const collect = (input: CollectInput): CompletionHandle => {
    const key = createTempWordId()
    const { setId, text } = input
    rememberRenderKey(key, key)

    const now = new Date().toISOString()
    const optimistic: WordListItem = {
      id: key,
      text,
      isMastered: false,
      completionStatus: input.autoComplete === false ? 'done' : 'pending',
      createdAt: now,
      updatedAt: now,
      meanings: (input.meanings ?? [])
        .filter((meaning) => meaning.meaning)
        .map((meaning) => ({
          meaning: meaning.meaning!,
          partOfSpeech: meaning.partOfSpeech ?? null,
        })),
    }
    void cancelRefetch(setId)
    // 送信より先に足す。呼んだ側は、同じ操作の中で着地先を描ける
    insertWord(queryClient, setId, optimistic)
    put(createEntry({ key, setId, wordId: null, text }))

    let reportSaved: (wordId: string | null) => void
    const saved = new Promise<string | null>((resolve) => {
      reportSaved = resolve
    })

    // 仮の id をサーバーの id に差し替える
    const adopt = (wordId: string) => {
      rememberRenderKey(wordId, key)
      // 一覧を開いていない画面（ホームの「眺める」と最近の言葉）にも、仮の言葉はある
      patchWord(queryClient, setId, key, { id: wordId })
      // 一覧を開いていないか、取り直しが先に済んで仮の言葉が消えていた場合。同じ id は重ならない
      if (!findCachedWord(queryClient, setId, wordId)) {
        insertWord(queryClient, setId, { ...optimistic, id: wordId })
      }
      invalidateWordCounts(queryClient, setId)
      reportSaved(wordId)
    }

    const reject = (error: unknown) => {
      const entry = entries.get(key)
      if (!entry) return
      removeWordFromCache(queryClient, setId, key)
      put({
        ...entry,
        phase: 'rejected',
        error: error instanceof Error ? error.message : '保存できませんでした',
        limit: limitOf(error),
      })
    }

    const run = async () => {
      let res: Response
      try {
        res = await api.postWord(
          setId,
          {
            text,
            locationLabel: input.locationLabel ?? null,
            imageKey: input.imageKey ?? null,
            meanings: input.meanings ?? [],
            autoComplete: input.autoComplete ?? true,
            completionPrompt: input.completionPrompt ?? null,
          },
          abort.signal,
        )
        if (!res.ok) throw await toApiError(res)
        await read(key, res, adopt)
      } catch (error) {
        reject(error)
        return
      }
      // 知らせが届く前に切れた場合は、保存されたかを確かめてから決める
      const entry = entries.get(key)
      if (!entry || entry.wordId) return
      const existing = await api
        .lookup(setId, text)
        .then((result) => result.existing)
        .catch(() => null)
      const latest = entries.get(key)
      if (!latest) return
      if (existing) {
        adopt(existing.id)
        put({ ...latest, wordId: existing.id, phase: 'handedOff' })
      } else {
        reject(new Error('保存できませんでした。通信環境を確認してください'))
      }
    }

    const finished = run().then(() => {
      const entry = entries.get(key) ?? abandoned(key, setId, text)
      reportSaved(entry.wordId)
      return entry
    })
    return { key, saved, finished }
  }

  /** 保存済みの言葉を補完し直す（失敗の再試行、指示つきの書き直し） */
  const complete = (
    target: { setId: string; wordId: string; text?: string },
    request: WordRecompleteRequest,
  ): CompletionHandle => {
    const { setId, wordId } = target
    const key = keyByWordId.get(wordId) ?? wordId
    const current = entries.get(key)
    // 書いている最中なら、重ねて頼まない
    if (current && isWriting(current)) {
      return { key, saved: Promise.resolve(wordId), finished: Promise.resolve(current) }
    }
    const text = target.text ?? findCachedWord(queryClient, setId, wordId)?.text ?? ''
    put({ ...createEntry({ key, setId, wordId, text }), phase: 'writing' })
    const before = findCachedWord(queryClient, setId, wordId)?.completionStatus
    patchWord(queryClient, setId, wordId, { completionStatus: 'pending' })
    patchWordDetail(queryClient, wordId, { completionStatus: 'pending' })

    const run = async () => {
      try {
        const res = await api.postComplete(setId, wordId, request, abort.signal)
        if (!res.ok) throw await toApiError(res)
        await read(key, res)
      } catch (error) {
        const completionStatus = before ?? 'done'
        patchWord(queryClient, setId, wordId, { completionStatus })
        patchWordDetail(queryClient, wordId, { completionStatus })
        const entry = entries.get(key)
        if (entry) {
          put({
            ...entry,
            phase: 'rejected',
            error: error instanceof Error ? error.message : '補完できませんでした',
            limit: limitOf(error),
          })
        }
      }
      return entries.get(key) ?? abandoned(key, setId, text)
    }

    return { key, saved: Promise.resolve(wordId), finished: run() }
  }

  return {
    collect,
    complete,
    get,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** この端末の持ち主が変わるとき。読むのをやめて忘れる */
    reset() {
      abort.abort()
      abort = new AbortController()
      entries.clear()
      keyByWordId.clear()
      emit()
    },
  }
}

export type CompletionStore = ReturnType<typeof createCompletionStore>
