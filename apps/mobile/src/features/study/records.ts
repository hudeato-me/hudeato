// 学習の記録（単語帳の仕分け・取り消し、クイズの回答と結果）の送信。
import type {
  CardSwipeRequest,
  ClientRecordId,
  QuizAnswerRequest,
  QuizSessionCreateRequest,
} from '@hudeato/schema'
import type { QueryClient } from '@tanstack/react-query'
import { randomUUID } from 'expo-crypto'
import { client, errorStatus, parseResponse } from '~/lib/api-client'
import { createOutbox, type OutboxEntry } from '~/lib/outbox'
import { studyOutboxKey } from '~/lib/query-client'
import type { useToast } from '~/ui/Toast'

// 冪等キーは送るときに記録の id（ClientRecordId）を付けるので、積む側は持たない
type SwipeBody = Omit<CardSwipeRequest, 'clientReviewId'>
type AnswerBody = Omit<QuizAnswerRequest, 'clientReviewId'>
type SessionBody = Omit<QuizSessionCreateRequest, 'clientSessionId'>

type StudyRecord =
  | { kind: 'swipe'; setId: string; body: SwipeBody }
  | { kind: 'answer'; setId: string; body: AnswerBody }
  | { kind: 'session'; setId: string; body: SessionBody }
  | { kind: 'undo'; setId: string; swipeId: string; reviewLogIds?: string[] }

const send = ({ id, payload }: OutboxEntry<StudyRecord>): Promise<unknown> => {
  const param = { setId: payload.setId }
  switch (payload.kind) {
    case 'swipe':
      return parseResponse(
        client.api.v1.cards[':setId'].swipe.$post({
          param,
          json: { ...payload.body, clientReviewId: id },
        }),
      )
    case 'answer':
      return parseResponse(
        client.api.v1.quiz[':setId'].answer.$post({
          param,
          json: { ...payload.body, clientReviewId: id },
        }),
      )
    case 'session':
      return parseResponse(
        client.api.v1.quiz[':setId'].sessions.$post({
          param,
          json: { ...payload.body, clientSessionId: id },
        }),
      )
    case 'undo':
      // 元の仕分けが届かなかったなら、戻すものも無い
      if (!payload.reviewLogIds?.length) return Promise.resolve(null)
      return parseResponse(
        client.api.v1.cards[':setId'].undo.$post({
          param,
          json: { reviewLogIds: payload.reviewLogIds },
        }),
      )
  }
}

// 通信の失敗・認証切れ・混雑・サーバーの不調は、あとで送れば届く
const isRetryable = (error: unknown) => {
  const status = errorStatus(error)
  return status === undefined || status === 401 || status === 429 || status >= 500
}

// 数え直しは、続けて仕分けている間は待つ（1枚ごとに取り直さない）
const REFRESH_DELAY_MS = 800

export function createStudyRecords(
  userId: string,
  queryClient: QueryClient,
  toast: ReturnType<typeof useToast>,
) {
  // 届いた仕分けの記録 ID。取り消すときに使う
  const reviewLogs = new Map<string, string[]>()
  const changedSets = new Set<string>()
  let holds = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  // 覚え具合が変わるので、一覧・ホーム・学習の数を取り直す
  const refresh = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (holds > 0) return
      for (const setId of changedSets) {
        void queryClient.invalidateQueries({ queryKey: ['words', setId] })
        void queryClient.invalidateQueries({ queryKey: ['quiz', 'sessions', setId] })
      }
      changedSets.clear()
    }, REFRESH_DELAY_MS)
  }

  const outbox = createOutbox<StudyRecord>({
    storageKey: studyOutboxKey(userId),
    send,
    isRetryable,
    onSent: ({ id, payload }, response, rewrite) => {
      changedSets.add(payload.setId)
      if (payload.kind !== 'swipe') return
      const { reviewLogIds } = response as { reviewLogIds: string[] }
      reviewLogs.set(id, reviewLogIds)
      rewrite((pending) =>
        pending.kind === 'undo' && pending.swipeId === id ? { ...pending, reviewLogIds } : pending,
      )
    },
    onDrop: ({ payload }, error) => {
      toast.show({
        id: 'study-record',
        tone: 'danger',
        message:
          payload.kind !== 'undo'
            ? '記録できなかった回答があります'
            : errorStatus(error) === 409
              ? 'ほかで学習した記録があるため、取り消せませんでした'
              : '取り消しを記録できませんでした',
      })
    },
    onDrain: refresh,
  })

  const push = (payload: StudyRecord) => {
    const id: ClientRecordId = randomUUID()
    outbox.push({ id, payload })
    return id
  }

  return {
    swipe: (setId: string, body: SwipeBody) => push({ kind: 'swipe', setId, body }),
    answer: (setId: string, body: AnswerBody) => push({ kind: 'answer', setId, body }),
    session: (setId: string, body: SessionBody) =>
      push({ kind: 'session', setId, body }),
    undo(setId: string, swipeId: string) {
      // まだ送り出していなければ、無かったことにできる
      if (outbox.cancel(swipeId)) return
      push({ kind: 'undo', setId, swipeId, reviewLogIds: reviewLogs.get(swipeId) })
    },
    /** 学習している間は取り直さない。返す関数で解く */
    holdRefresh() {
      holds += 1
      return () => {
        holds -= 1
        if (holds === 0) refresh()
      }
    },
    idle: outbox.idle,
    size: outbox.size,
    subscribe: outbox.subscribe,
    resume: outbox.resume,
    dispose() {
      clearTimeout(timer)
      outbox.dispose()
    },
  }
}

export type StudyRecords = ReturnType<typeof createStudyRecords>
