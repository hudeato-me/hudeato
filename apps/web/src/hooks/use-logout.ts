import { useQueryClient } from '@tanstack/react-query'
import { useRouteContext, useRouter } from '@tanstack/react-router'
import { useCallback, useRef, useState } from 'react'
import { useToast } from '~/components/ui/toast'
import { authClient } from '~/lib/auth-client'
import { clearUserCache } from '~/lib/query-client'
import { discardStudyOutbox, studyOutbox } from '~/lib/study/client-outbox'
import { flushDeletions } from '~/lib/words/deletions'

// 未送信の学習記録を送り切るのを待つ長さ、他のタブが送り終えるのを待つ間、待っていることを伝え始めるまでの間
const RECORDS_WAIT_MS = 5000
const OTHER_TAB_GRACE_MS = 500
const RECORDS_NOTICE_MS = 400

/**
 * ログアウトしてログイン画面へ移り、この端末に残したデータを消す。
 * isLeaving は押してから移るまで（二重押しを止め、待っていることを見せる）
 */
export function useLogout() {
    const queryClient = useQueryClient()
    const router = useRouter()
    const toast = useToast()
    const userId = useRouteContext({ from: '/_content', select: ({ session }) => session.user.id })
    const [isLeaving, setLeaving] = useState(false)
    const isRunningRef = useRef(false)

    /** 学習の記録を送り切る。送れずに残った件数を返す */
    const sendRecords = useCallback(async () => {
        const outbox = studyOutbox(userId, queryClient)
        const notice = setTimeout(() => {
            if (outbox.size() > 0) toast.show({ id: 'logout', message: '学習の記録を送っています' })
        }, RECORDS_NOTICE_MS)
        const unsent = await outbox.flush(RECORDS_WAIT_MS, OTHER_TAB_GRACE_MS)
        clearTimeout(notice)
        return unsent
    }, [queryClient, toast, userId])

    const logout = useCallback(
        async function run({ discardRecords = false } = {}) {
            if (isRunningRef.current) return
            isRunningRef.current = true
            setLeaving(true)
            const stay = () => {
                isRunningRef.current = false
                setLeaving(false)
            }

            // 取り消しを待っている削除は、ログイン中のうちに送る
            await flushDeletions()
            const unsent = discardRecords ? 0 : await sendRecords()
            if (unsent > 0) {
                stay()
                toast.show({
                    id: 'logout',
                    tone: 'danger',
                    message: `未送信の学習記録${unsent}件が消えます`,
                    action: { label: 'ログアウト', onAction: () => void run({ discardRecords: true }) },
                })
                return
            }
            const isSignedOut = await authClient
                .signOut()
                .then((result) => !result.error)
                .catch(() => false)
            if (!isSignedOut) {
                stay()
                toast.show({
                    id: 'logout',
                    tone: 'danger',
                    message: 'ログアウトできませんでした。通信環境を確認してください',
                    action: { label: '再試行', onAction: () => void run({ discardRecords }) },
                })
                return
            }
            toast.dismiss('logout')
            discardStudyOutbox(userId)
            // 先に画面を離れる。表示中にキャッシュを消すと、取り直しが 401 になり戻り先つきで飛ばされる
            await router.navigate({ to: '/login' })
            await clearUserCache(queryClient)
        },
        [queryClient, router, sendRecords, toast, userId],
    )

    return { logout, isLeaving }
}
