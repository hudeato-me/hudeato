// 集める・AI に書き直してもらう の進み具合。画面を閉じても生成は続くので、
// 画面の外（ここ）で持ち、一覧・ホーム・詳細が同じ途中経過を描く。
import {
  LimitExceededErrorSchema,
  type CompletionStreamEvent,
  type PartialGeneratedMeaning,
  type WordRecompleteRequest,
} from '@hudeato/schema'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { onlineManager, type QueryClient } from '@tanstack/react-query'
import { randomUUID } from 'expo-crypto'
import { AppState } from 'react-native'
import { client, errorBody, errorStatus, parseResponse } from '~/lib/api-client'
import { readCompletionEvents, SSE_HEADERS } from '~/lib/completion-stream'
import { haptics } from '~/lib/haptics'
import { unsentWordsKey } from '~/lib/query-client'
import { createStore } from '~/lib/store'
import type { useToast } from '~/ui/Toast'
import { discardPhoto, uploadPhoto, type Picked } from './photo'
import { insertCollectedWord, refreshWords, wordKeys, type WordDetail } from './queries'

export type CaptureDraft = {
  setId: string
  text: string
  /** 出会った文脈。意味の出典欄に残す */
  source?: string | null
  locationLabel?: string | null
  photo?: {
    /** 端末の写真。送り直すときに使う */
    source: Picked
    /** 写真の送信。届いたら画像のキーになる */
    upload?: Promise<string>
    imageKey?: string
  } | null
}

export type CapturePhase =
  | 'saving'
  /** AI が意味を書いている */
  | 'writing'
  | 'done'
  /** 言葉は保存できたが、意味は書いていない（上限や失敗） */
  | 'saved'
  /** 裏側で書き続けている（届いたら一覧に反映される） */
  | 'delayed'
  /** すでに集めた言葉だった */
  | 'duplicate'
  /** 保存できなかった */
  | 'failed'

export type Capture = {
  key: string
  setId: string
  text: string
  wordId?: string
  phase: CapturePhase
  meanings: PartialGeneratedMeaning[]
  message?: string
  canRetry?: boolean
  /** 通信が戻るのを待っている */
  isWaiting?: boolean
  photoFailed?: boolean
  draft?: CaptureDraft
}

export const LIMIT_MESSAGE = 'プランの上限に達しました'
const SAVE_FAILED_MESSAGE = '保存できませんでした。通信を確認してください'
const WAITING_MESSAGE = 'つながったら自動で保存します'
const AI_FAILED_MESSAGE = 'AI が意味を書けませんでした'
const DELAYED_MESSAGE = '時間がかかっています。裏側で書き続けます'

/** 同じ言葉かどうか。API の重複判定と同じく、前後の空白と大文字小文字を区別しない */
export const normalizeWord = (text: string) => text.trim().normalize('NFC').toLowerCase()

export const isWriting = (capture: Capture | undefined) =>
  capture?.phase === 'saving' || capture?.phase === 'writing'

// 言葉を登録しないことになった写真は、サーバーに残さない
const release = ({ photo }: CaptureDraft) => {
  if (photo?.imageKey) discardPhoto(photo.imageKey)
  else void photo?.upload?.then(discardPhoto).catch(() => {})
}

/** まだサーバーに届いていない言葉。端末に残して、次に開いたときにも送る */
const isUnsent = (capture: Capture) =>
  !capture.wordId && !!capture.draft && (capture.phase === 'saving' || capture.phase === 'failed')

type Unsent = Pick<Capture, 'key' | 'canRetry'> & { draft: CaptureDraft }

export function createCaptureStore(
  queryClient: QueryClient,
  userId: string,
  toast: ReturnType<typeof useToast>,
) {
  const store = createStore<ReadonlyMap<string, Capture>>(new Map())
  const storageKey = unsentWordsKey(userId)
  let isLoaded = false
  let isDisposed = false
  let stored: string | null = null

  const persist = () => {
    if (!isLoaded || isDisposed) return
    const unsent: Unsent[] = [...store.get().values()].filter(isUnsent).map((capture) => ({
      key: capture.key,
      canRetry: capture.canRetry,
      draft: capture.draft!,
    }))
    // 送信中の写真（Promise）は残せない。届いた分は imageKey で残る
    const next = JSON.stringify(unsent, (field, value) => (field === 'upload' ? undefined : value))
    if (next === stored) return
    stored = next
    const write = unsent.length
      ? AsyncStorage.setItem(storageKey, next)
      : AsyncStorage.removeItem(storageKey)
    void write.catch(() => {})
  }

  const put = (capture: Capture) =>
    store.set((current) => new Map(current).set(capture.key, capture))

  const patch = (key: string, changes: Partial<Capture>) =>
    store.set((current) => {
      const capture = current.get(key)
      return capture ? new Map(current).set(key, { ...capture, ...changes }) : current
    })

  // 詳細を開いていれば、取り直しを待たずに書き上がった意味へ差し替える
  const applyDone = (
    setId: string,
    wordId: string,
    event: Extract<CompletionStreamEvent, { type: 'done' }>,
  ) => {
    queryClient.setQueryData<WordDetail>(wordKeys.detail(setId, wordId), (word) =>
      word
        ? {
            ...word,
            completionStatus: 'done',
            meanings: event.meanings.map((meaning) => ({
              ...meaning,
              createdAt: word.createdAt,
              updatedAt: word.updatedAt,
            })),
          }
        : word,
    )
  }

  const consume = async (key: string, response: Parameters<typeof readCompletionEvents>[0]) => {
    for await (const event of readCompletionEvents(response)) {
      const capture = store.get().get(key)
      if (!capture) return
      if (event.type === 'created') {
        patch(key, {
          wordId: event.wordId,
          phase: event.completionStatus === 'pending' ? 'writing' : 'done',
        })
        insertCollectedWord(queryClient, capture.setId, {
          id: event.wordId,
          text: capture.text,
          completionStatus: event.completionStatus,
        })
      } else if (event.type === 'partial') {
        patch(key, { phase: 'writing', meanings: event.meanings })
      } else if (event.type === 'done') {
        patch(key, { phase: 'done', meanings: event.meanings, message: undefined })
        if (capture.wordId) applyDone(capture.setId, capture.wordId, event)
      } else if (event.limit) {
        haptics.warning()
        patch(key, { phase: 'saved', message: LIMIT_MESSAGE })
      } else {
        patch(
          key,
          event.retrying
            ? { phase: 'delayed', message: DELAYED_MESSAGE }
            : { phase: 'saved', message: AI_FAILED_MESSAGE },
        )
      }
    }
    // 終わりの知らせが無いまま切れたら、続きはサーバーに任せる
    if (store.get().get(key)?.phase === 'writing') {
      patch(key, { phase: 'delayed', message: DELAYED_MESSAGE })
    }
  }

  const failure = () =>
    onlineManager.isOnline()
      ? { message: SAVE_FAILED_MESSAGE, isWaiting: false }
      : { message: WAITING_MESSAGE, isWaiting: true }

  const fail = (key: string, error: unknown) => {
    const capture = store.get().get(key)
    if (!capture) return
    const limit = LimitExceededErrorSchema.safeParse(errorBody(error))
    if (errorStatus(error) === 402 || limit.success) {
      haptics.warning()
      patch(key, { phase: 'failed', message: LIMIT_MESSAGE, canRetry: false, isWaiting: false })
    } else if (capture.wordId) {
      patch(key, { phase: 'delayed', message: DELAYED_MESSAGE })
    } else {
      const state = failure()
      if (!state.isWaiting) haptics.error()
      patch(key, { phase: 'failed', canRetry: true, ...state })
    }
  }

  /** 写真を送り終えた画像のキー。送れなかったら、端末の写真からもう一度だけ試す */
  const sendPhoto = async (key: string, draft: CaptureDraft) => {
    const photo = draft.photo
    if (!photo) return null
    try {
      photo.imageKey ??= await (photo.upload ?? uploadPhoto(photo.source)).catch(() =>
        uploadPhoto(photo.source),
      )
      persist()
      return photo.imageKey
    } catch {
      patch(key, { photoFailed: true })
      return null
    }
  }

  const run = async (key: string, draft: CaptureDraft) => {
    try {
      // 打った直後に送っても二重に登録しないように、保存の前に必ず確かめる
      const found = await parseResponse(
        client.api.v1.sets[':setId'].words.lookup.$get({
          param: { setId: draft.setId },
          query: { text: draft.text },
        }),
      )
      if (found.existing) {
        release(draft)
        haptics.warning()
        patch(key, { phase: 'duplicate', wordId: found.existing.id })
        return
      }
      const imageKey = await sendPhoto(key, draft)
      const response = await client.api.v1.sets[':setId'].words.$post(
        {
          param: { setId: draft.setId },
          json: {
            text: draft.text,
            meanings: draft.source ? [{ slot: 1, meaning: '', source: draft.source }] : [],
            autoComplete: true,
            locationLabel: draft.locationLabel ?? null,
            imageKey,
          },
        },
        { headers: SSE_HEADERS },
      )
      await consume(key, response)
    } catch (error) {
      fail(key, error)
    } finally {
      if (store.get().get(key)?.wordId) refreshWords(queryClient, draft.setId)
    }
  }

  const retry = (key: string) => {
    const capture = store.get().get(key)
    if (!capture?.draft || capture.phase !== 'failed') return Promise.resolve()
    patch(key, { phase: 'saving', message: undefined, isWaiting: false })
    return run(key, capture.draft)
  }

  const remove = (key: string) =>
    store.set((current) => {
      const next = new Map(current)
      next.delete(key)
      return next
    })

  // 通信が戻ったら、待っていた言葉を集めた順に送る
  let isResending = false
  const resume = async () => {
    if (isResending || !isLoaded) return
    isResending = true
    for (const { key, phase, canRetry } of [...store.get().values()]) {
      if (isDisposed || !onlineManager.isOnline()) break
      if (phase !== 'failed' || !canRetry) continue
      await retry(key)
      const sent = store.get().get(key)
      if (sent?.wordId && sent.phase !== 'duplicate') {
        toast.show({ id: `resent-${key}`, message: `「${sent.text}」を保存しました` })
      }
    }
    isResending = false
  }

  // 前に送れなかった言葉を戻す
  const load = async () => {
    const value = await AsyncStorage.getItem(storageKey).catch(() => null)
    for (const { key, canRetry, draft } of value ? (JSON.parse(value) as Unsent[]) : []) {
      put({
        key,
        setId: draft.setId,
        text: draft.text,
        phase: 'failed',
        canRetry,
        message: canRetry ? WAITING_MESSAGE : LIMIT_MESSAGE,
        isWaiting: !!canRetry,
        meanings: [],
        draft,
      })
    }
  }

  let stop = () => {}

  /** 端末への保存と送り直しを始める。返す関数で止める */
  const start = () => {
    isDisposed = false
    const unsubscribePersist = store.subscribe(persist)
    const unsubscribeOnline = onlineManager.subscribe((isOnline) => {
      if (isOnline) void resume()
    })
    const appState = AppState.addEventListener('change', (status) => {
      if (status === 'active') void resume()
    })
    void (isLoaded ? Promise.resolve() : load()).then(() => {
      isLoaded = true
      persist()
      void resume()
    })
    stop = () => {
      isDisposed = true
      unsubscribePersist()
      unsubscribeOnline()
      appState.remove()
    }
    return () => stop()
  }

  return {
    ...store,

    /** 集める。すぐにキーを返し、保存と生成は裏で進める。同じ言葉が送信中ならそのキーを返す。 */
    submit(draft: CaptureDraft): string {
      const same = [...store.get().values()].filter(
        (capture) =>
          capture.draft?.setId === draft.setId &&
          normalizeWord(capture.text) === normalizeWord(draft.text),
      )
      const sending = same.find((capture) => capture.phase !== 'failed')
      if (sending) return sending.key
      // 送れなかった分を書き直したら、そちらに置き換える
      for (const failed of same) {
        if (draft.photo) release(failed.draft!)
        else draft.photo = failed.draft!.photo
        remove(failed.key)
      }
      const key = randomUUID()
      put({ key, setId: draft.setId, text: draft.text, phase: 'saving', meanings: [], draft })
      void run(key, draft)
      return key
    },

    retry: (key: string) => void retry(key),

    /** 送れなかった言葉を、送らずに消す。 */
    discard(key: string) {
      const capture = store.get().get(key)
      if (capture?.draft) release(capture.draft)
      remove(key)
    },

    resume: () => void resume(),

    unsentCount: () => [...store.get().values()].filter(isUnsent).length,

    /** 送信中の言葉が届くのを、timeoutMs まで待つ。 */
    idle(timeoutMs: number) {
      const isSending = () =>
        [...store.get().values()].some((capture) => capture.phase === 'saving')
      if (!isSending()) return Promise.resolve()
      return new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer)
          unsubscribe()
          resolve()
        }
        const timer = setTimeout(done, timeoutMs)
        const unsubscribe = store.subscribe(() => {
          if (!isSending()) done()
        })
      })
    },

    start,

    /** これ以降は端末に書かず、送り直しもしない */
    stop: () => stop(),

    /** 保存済みの言葉の意味を、AI に書いてもらう。 */
    async complete(
      { setId, wordId, text }: { setId: string; wordId: string; text: string },
      request: WordRecompleteRequest,
    ) {
      const key = `word-${wordId}`
      if (isWriting(store.get().get(key))) return
      put({ key, setId, wordId, text, phase: 'writing', meanings: [] })
      try {
        const response = await client.api.v1.sets[':setId'].words[':wordId'].complete.$post(
          { param: { setId, wordId }, json: request },
          { headers: SSE_HEADERS },
        )
        await consume(key, response)
      } catch (error) {
        const limited = errorStatus(error) === 402
        if (limited) haptics.warning()
        else haptics.error()
        patch(key, { phase: 'saved', message: limited ? LIMIT_MESSAGE : AI_FAILED_MESSAGE })
      } finally {
        refreshWords(queryClient, setId)
      }
    },

    /** 言葉を消したり手で直したりしたら、生成の途中経過は使わない。 */
    forget(wordId: string) {
      store.set((current) => {
        const next = new Map(current)
        for (const [key, capture] of current) if (capture.wordId === wordId) next.delete(key)
        return next.size === current.size ? current : next
      })
    },
  }
}

export type CaptureStore = ReturnType<typeof createCaptureStore>

/** その言葉の、いちばん新しい途中経過。 */
export const captureOfWord = (wordId: string) => (captures: ReadonlyMap<string, Capture>) => {
  let found: Capture | undefined
  for (const capture of captures.values()) {
    if (capture.wordId === wordId && capture.phase !== 'duplicate') found = capture
  }
  return found
}
