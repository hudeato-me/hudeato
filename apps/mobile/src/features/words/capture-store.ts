// 集める・AI に書き直してもらう の進み具合。画面を閉じても生成は続くので、
// 画面の外（ここ）で持ち、一覧・ホーム・詳細が同じ途中経過を描く。
import {
  LimitExceededErrorSchema,
  type CompletionStreamEvent,
  type PartialGeneratedMeaning,
  type WordRecompleteRequest,
} from '@hudeato/schema'
import type { QueryClient } from '@tanstack/react-query'
import { client, errorBody, errorStatus, parseResponse } from '~/lib/api-client'
import { readCompletionEvents, SSE_HEADERS } from '~/lib/completion-stream'
import { haptics } from '~/lib/haptics'
import { createStore } from '~/lib/store'
import { discardPhoto } from './photo'
import { insertCollectedWord, refreshWords, wordKeys, type WordDetail } from './queries'

export type CaptureDraft = {
  setId: string
  text: string
  /** 出会った文脈。意味の出典欄に残す */
  source?: string | null
  locationLabel?: string | null
  /** 写真の送信。届いたら画像のキーになる */
  photo?: Promise<string> | null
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
  photoFailed?: boolean
  draft?: CaptureDraft
}

export const LIMIT_MESSAGE = 'プランの上限に達しました'
const SAVE_FAILED_MESSAGE = '保存できませんでした。通信を確認してください'
const AI_FAILED_MESSAGE = 'AI が意味を書けませんでした'
const DELAYED_MESSAGE = '時間がかかっています。裏側で書き続けます'

/** 同じ言葉かどうか。API の重複判定と同じく、前後の空白と大文字小文字を区別しない */
export const normalizeWord = (text: string) => text.trim().normalize('NFC').toLowerCase()

export const isWriting = (capture: Capture | undefined) =>
  capture?.phase === 'saving' || capture?.phase === 'writing'

// 言葉を登録しないことになった写真は、サーバーに残さない
const release = (draft: CaptureDraft) => {
  void draft.photo?.then(discardPhoto).catch(() => {})
}

export function createCaptureStore(queryClient: QueryClient) {
  const store = createStore<ReadonlyMap<string, Capture>>(new Map())
  let sequence = 0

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

  const fail = (key: string, error: unknown) => {
    const capture = store.get().get(key)
    if (!capture) return
    const limit = LimitExceededErrorSchema.safeParse(errorBody(error))
    if (errorStatus(error) === 402 || limit.success) {
      if (capture.draft) release(capture.draft)
      haptics.warning()
      patch(key, { phase: 'failed', message: LIMIT_MESSAGE, canRetry: false })
    } else if (capture.wordId) {
      patch(key, { phase: 'delayed', message: DELAYED_MESSAGE })
    } else {
      haptics.error()
      patch(key, { phase: 'failed', message: SAVE_FAILED_MESSAGE, canRetry: true })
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
      const imageKey = await draft.photo?.catch(() => {
        patch(key, { photoFailed: true })
        return null
      })
      const response = await client.api.v1.sets[':setId'].words.$post(
        {
          param: { setId: draft.setId },
          json: {
            text: draft.text,
            meanings: draft.source ? [{ slot: 1, meaning: '', source: draft.source }] : [],
            autoComplete: true,
            locationLabel: draft.locationLabel ?? null,
            imageKey: imageKey ?? null,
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

  return {
    ...store,

    /** 集める。すぐにキーを返し、保存と生成は裏で進める。同じ言葉が送信中ならそのキーを返す。 */
    submit(draft: CaptureDraft): string {
      const same = [...store.get().values()].find(
        (capture) =>
          capture.draft?.setId === draft.setId &&
          capture.phase !== 'failed' &&
          normalizeWord(capture.text) === normalizeWord(draft.text),
      )
      if (same) return same.key
      const key = `capture-${++sequence}`
      put({ key, setId: draft.setId, text: draft.text, phase: 'saving', meanings: [], draft })
      void run(key, draft)
      return key
    },

    retry(key: string) {
      const capture = store.get().get(key)
      if (!capture?.draft) return
      patch(key, { phase: 'saving', message: undefined })
      void run(key, capture.draft)
    },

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
