import type {
    CardSwipeRequest,
    CardSwipeResponse,
    ClientRecordId,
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
import { createEntryStore } from './outbox-store'

export type StudyRecord =
    // clientReviewId と clientSessionId は、送るときに記録の id（ClientRecordId）を付ける。
    // 同じ id は何度送っても1回だけ記録されるので、送り直しや他のタブと重なっても増えない
    | { kind: 'answer'; setId: string; body: Omit<QuizAnswerRequest, 'clientReviewId'> }
    | { kind: 'swipe'; setId: string; body: Omit<CardSwipeRequest, 'clientReviewId'> }
    | { kind: 'undo'; setId: string; swipe: Omit<CardSwipeRequest, 'clientReviewId'>; swipeEntryId: string }
    | { kind: 'session'; setId: string; body: Omit<QuizSessionCreateRequest, 'clientSessionId'> }

/** 記録を戻せなかった・捨てたときの知らせ */
export type StudyRecordFailure = (record: StudyRecord) => void

const storageKey = (userId: string) => `hudeato:study-outbox:${userId}`

// 認証切れと混雑・サーバー側の不調・通信の失敗は、あとで送れば届く
const isRetryable = (error: unknown) =>
    !(error instanceof ApiError) || error.status === 401 || error.status === 429 || error.status >= 500

const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404

// 同じ clientReviewId は何度送っても1回だけ記録され、最初の結果が返る
const postSwipe = async (setId: string, json: CardSwipeRequest) =>
    readJson<CardSwipeResponse>(await client.api.v1.cards[':setId'].swipe.$post({ param: { setId }, json }))

const send = async (
    { id, payload }: OutboxEntry<StudyRecord>,
    result: (id: string) => unknown,
): Promise<unknown> => {
    const param = { setId: payload.setId }
    switch (payload.kind) {
        case 'answer':
            return readJson(
                await client.api.v1.quiz[':setId'].answer.$post({
                    param,
                    json: { ...payload.body, clientReviewId: id },
                }),
            )
        case 'swipe':
            return postSwipe(payload.setId, { ...payload.body, clientReviewId: id })
        case 'session':
            return readJson(
                await client.api.v1.quiz[':setId'].sessions.$post({
                    param,
                    json: { ...payload.body, clientSessionId: id },
                }),
            )
        case 'undo': {
            let swiped = result(payload.swipeEntryId) as CardSwipeResponse | null | undefined
            // 前に開いたときや別のタブで送った記録は、結果が手元に無い。同じ ID で送り直して受け取る
            if (swiped === undefined) {
                swiped = await postSwipe(payload.setId, {
                    ...payload.swipe,
                    clientReviewId: payload.swipeEntryId,
                })
            }
            // 元のスワイプを捨てたなら、戻すものも無い
            if (!swiped || swiped.reviewLogIds.length === 0) return null
            try {
                return await readJson(
                    await client.api.v1.cards[':setId'].undo.$post({
                        param,
                        json: { reviewLogIds: swiped.reviewLogIds },
                    }),
                )
            } catch (error) {
                // 前に届いていた取り消し（返事だけ失われた）や、消した言葉
                if (isNotFound(error)) return null
                throw error
            }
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

// タブをまたいで順番に送る
const exclusiveAcrossTabs = (name: string) =>
    'locks' in navigator
        ? <T>(task: () => Promise<T>) => navigator.locks.request(name, task) as Promise<T>
        : undefined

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
        ...createEntryStore<StudyRecord>(storageKey(userId), () => window.localStorage),
        exclusive: exclusiveAcrossTabs(storageKey(userId)),
        // 別の言葉のめくりは順番が入れ替わってもよいので、たまった分を早く届ける
        laneOf: (record) => {
            if (record.kind === 'swipe') return record.body.wordId
            if (record.kind === 'undo') return record.swipe.wordId
            return null
        },
        isOffline: () => navigator.onLine === false,
    })
    window.addEventListener('online', () => outbox.resume())
    // 裏にいる間は online が届かないことがあるので、戻ってきたときにも送る
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') outbox.resume()
    })
    instance = { userId, outbox }
    outbox.resume()
    return outbox
}

/** この端末に残した送信箱を消す。送れていない記録も捨てる */
export function discardStudyOutbox(userId: string) {
    if (instance?.userId === userId) instance.outbox.clear()
    try {
        window.localStorage.removeItem(storageKey(userId))
    } catch {
        // 保存できない環境では、残っているものも無い
    }
}

/** 記録を積む。返した id（records と同じ並び）で取り下げ・取り消し・行き先の確認ができる */
export function recordStudy(outbox: Outbox<StudyRecord>, records: StudyRecord[]): string[] {
    const entries = records.map((payload) => {
        const id: ClientRecordId = crypto.randomUUID()
        return { id, payload }
    })
    // 出題の順番が変わるので、先読みしておいた問題は捨てる
    dropQuizDecks()
    outbox.push(...entries)
    return entries.map((entry) => entry.id)
}
