import type { StudySummaryResponse } from '@hudeato/schema'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouteContext } from '@tanstack/react-router'
import { useEffect, useMemo } from 'react'
import { useToast } from '~/components/ui/toast'
import { client } from '~/lib/api-client'
import { readJson } from '~/lib/api-error'
import { onStudyRecordFailure, recordStudy, studyOutbox, type StudyRecord } from '~/lib/study/client-outbox'
import { studyKeys } from '~/lib/study/keys'
import { OFFLINE_AWARE } from '~/lib/study/query-options'

// 直前の回答が届くのを待つ上限。これ以上は、待たずに次の問題を作る
const ANSWERS_WAIT_MS = 2500

/** 学習を始める画面の数と、次に出る言葉。開くたびに取り直し、その間は前の数を見せる */
export const useStudySummary = (wordSetId: string) =>
    useQuery({
        queryKey: studyKeys.summary(wordSetId),
        queryFn: async ({ signal }) =>
            readJson<StudySummaryResponse>(
                await client.api.v1.study[':setId'].summary.$get(
                    { param: { setId: wordSetId } },
                    { init: { signal } },
                ),
            ),
        enabled: !!wordSetId,
        staleTime: 0,
        ...OFFLINE_AWARE,
    })

/** 回答・スワイプ・取り消しを、画面を待たせずに記録する */
export function useStudyRecorder() {
    const { session } = useRouteContext({ from: '/_content' })
    const queryClient = useQueryClient()

    return useMemo(() => {
        const outbox = studyOutbox(session.user.id, queryClient)
        return {
            record: (record: StudyRecord) => recordStudy(outbox, [record])[0],
            recordAll: (records: StudyRecord[]) => recordStudy(outbox, records),
            cancel: (id: string) => outbox.cancel(id),
            delivery: (id: string, timeoutMs: number) => outbox.delivery(id, timeoutMs),
            /** ここまでの記録が届くまで待つ（次の問題を作る前に呼ぶ） */
            settled: () => outbox.idle(ANSWERS_WAIT_MS),
        }
    }, [session.user.id, queryClient])
}

/**
 * ログイン後の画面すべてで呼ぶ。前に届かなかった記録を、学習の画面を開かなくても送り、
 * 送り直しても届かない記録は黙って捨てずに知らせる
 */
export function useStudySync(userId: string) {
    const queryClient = useQueryClient()
    const { show } = useToast()

    useEffect(() => {
        const unsubscribe = onStudyRecordFailure((record) => {
            show({
                // 同じ id なので、続けて失敗しても重ならない
                id: 'study-record',
                tone: 'danger',
                message:
                    record.kind === 'undo'
                        ? '戻した1枚の記録を取り消せませんでした。次にめくると上書きされます'
                        : '学習の記録を一部保存できませんでした',
            })
        })
        studyOutbox(userId, queryClient)
        return unsubscribe
    }, [userId, queryClient, show])
}
