import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { useCallback } from 'react'
import { useToast } from '~/components/ui/toast'
import { authClient } from '~/lib/auth-client'

/** ログアウトしてログイン画面へ移り、この端末に残したデータを消す。 */
export function useLogout() {
    const queryClient = useQueryClient()
    const router = useRouter()
    const toast = useToast()

    const logout = useCallback(async () => {
        const isSignedOut = await authClient
            .signOut()
            .then((result) => !result.error)
            .catch(() => false)
        if (!isSignedOut) {
            toast.show({
                id: 'logout',
                tone: 'danger',
                message: 'ログアウトできませんでした。通信環境を確認してください',
                action: { label: '再試行', onAction: () => void logout() },
            })
            return
        }
        // 先に画面を離れる。表示中にキャッシュを消すと、取り直しが 401 になり戻り先つきで飛ばされる
        await router.navigate({ to: '/login' })
        queryClient.clear()
        const { del } = await import('idb-keyval')
        await del('REACT_QUERY_OFFLINE_CACHE')
    }, [queryClient, router, toast])

    return logout
}
