import type {
    CardSwipeRequest,
    CardSwipeResponse,
    QuizAnswerRequest,
    QuizSessionCreateRequest,
} from '@hudeato/schema'
import type { QueryClient } from '@tanstack/react-query'
import { client } from '~/lib/api-client'
import { ApiError, readJson } from '~/lib/api-error'
import { quizKeys } from '~/hooks/use-quiz'
import { wordKeys } from '~/lib/words/keys'
import { studyKeys } from './keys'
import { createOutbox, type Outbox, type OutboxEntry } from './outbox'
import { dropQuizDecks } from './quiz-deck'

export type StudyRecord =
    | { kind: 'answer'; setId: string; body: QuizAnswerRequest }
    | { kind: 'swipe'; setId: string; body: CardSwipeRequest }
    | { kind: 'undo'; setId: string; swipeEntryId: string }
    | { kind: 'session'; setId: string; body: QuizSessionCreateRequest }

/** 記録を戻せなかった・捨てたときの知らせ */
export type StudyRecordFailure = (record: StudyRecord) => void

const storageKey = (userId: string) => `hudeato:study-outbox:${userId}`

// 認証切れと混雑・サーバー側の不調・通信の失敗は、あとで送れば届く
const isRetryable = (error: unknown) =>
    !(error instanceof ApiError) || error.status === 401 || error.status === 429 || error.status >= 500

const send = async (
    { payload }: OutboxEntry<StudyRecord>,
    result: (id: string) => unknown,
): Promise<unknown> => {
    const param = { setId: payload.setId }
    switch (payload.kind) {
        case 'answer':
            return readJson(await client.api.v1.quiz[':setId'].answer.$post({ param, json: payload.body }))
        case 'swipe':
            return readJson(await client.api.v1.cards[':setId'].swipe.$post({ param, json: payload.body }))
        case 'session':
            return readJson(await client.api.v1.quiz[':setId'].sessions.$post({ param, json: payload.body }))
        case 'undo': {
            const swiped = result(payload.swipeEntryId) as CardSwipeResponse | undefined
            // 元のスワイプが届かなかったなら、戻すものも無い
            if (!swiped || swiped.reviewLogIds.length === 0) return null
            return readJson(
                await client.api.v1.cards[':setId'].undo.$post({
                    param,
                    json: { reviewLogIds: swiped.reviewLogIds },
                }),
            )
        }
    }
}

let instance: { userId: string; outbox: Outbox<StudyRecord> } | null = null
const failureListeners = new Set<StudyRecordFailure>()

export const onStudyRecordFailure = (listener: StudyRecordFailure) => {
    failureListeners.add(listener)
    return () => {
        failureListeners.delete(listener)
    }
}

/** ログイン中の人の送信箱。前に届かなかった記録があれば、作った時点で送り始める */
export function studyOutbox(userId: string, queryClient: QueryClient): Outbox<StudyRecord> {
    if (instance?.userId === userId) return instance.outbox
    const touchedSets = new Set<string>()
    const outbox = createOutbox<StudyRecord>({
        send: async (entry, result) => {
            const response = await send(entry, result)
            touchedSets.add(entry.payload.setId)
            return response
        },
        isRetryable,
        onDrop: ({ payload }) => failureListeners.forEach((listener) => listener(payload)),
        // 覚えた・忘れたが変わるので、言葉の一覧や学習の数は取り直す。
        // 言葉の数は変わらないので、出題中にも開いているセットの一覧は取り直さない
        onDrain: () => {
            for (const setId of touchedSets) {
                void queryClient.invalidateQueries({ queryKey: wordKeys.bySet(setId) })
                void queryClient.invalidateQueries({ queryKey: wordKeys.dashboard(setId) })
                void queryClient.invalidateQueries({ queryKey: studyKeys.set(setId) })
                void queryClient.invalidateQueries({ queryKey: quizKeys.sessions(setId) })
            }
            touchedSets.clear()
        },
        load: () => {
            try {
                return JSON.parse(window.localStorage.getItem(storageKey(userId)) ?? '[]')
            } catch {
                return []
            }
        },
        save: (entries) => {
            try {
                window.localStorage.setItem(storageKey(userId), JSON.stringify(entries))
            } catch {
                // 保存できない環境では、開いている間だけ持っておく
            }
        },
        isOffline: () => navigator.onLine === false,
    })
    window.addEventListener('online', () => outbox.resume())
    instance = { userId, outbox }
    outbox.resume()
    return outbox
}

/** 記録を1件積む。返した id で取り下げ・取り消しができる */
export function recordStudy(outbox: Outbox<StudyRecord>, record: StudyRecord): string {
    const id = crypto.randomUUID()
    // 出題の順番が変わるので、先読みしておいた問題は捨てる
    dropQuizDecks()
    outbox.push({ id, payload: record })
    return id
}
