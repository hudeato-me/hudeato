import { useRouter } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { OfflineIcon } from '~/components/ui/core-icons'
import { ErrorState } from '~/components/ui/ErrorState'
import { fetchSession } from '~/lib/session'

// 自動で再接続を試す間隔。最後の値を繰り返す。
const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 15000]

/**
 * ログイン状態を確認できないときの画面。ログイン画面には飛ばさず、今の URL のまま
 * 裏で再接続を試し、つながったら元の画面を表示する。
 */
export function ConnectionErrorScreen() {
    const router = useRouter()
    const [isRetrying, setIsRetrying] = useState(false)
    const isReconnectingRef = useRef(false)

    const reconnect = useCallback(async () => {
        if (isReconnectingRef.current) return
        isReconnectingRef.current = true
        try {
            await fetchSession()
            // 応答が返った。未ログインだった場合の移動も含めて、ルートのガードに任せる
            await router.invalidate()
        } catch {
            // まだつながらない。次の自動再接続か手動の再試行を待つ
        } finally {
            isReconnectingRef.current = false
        }
    }, [router])

    useEffect(() => {
        let cancelled = false
        let timer: ReturnType<typeof setTimeout>
        const scheduleReconnect = (attempt: number) => {
            const delay = RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)]
            timer = setTimeout(async () => {
                if (document.visibilityState === 'visible') await reconnect()
                if (!cancelled) scheduleReconnect(attempt + 1)
            }, delay)
        }
        const reconnectWhenVisible = () => {
            if (document.visibilityState === 'visible') void reconnect()
        }
        scheduleReconnect(0)
        window.addEventListener('online', reconnect)
        document.addEventListener('visibilitychange', reconnectWhenVisible)
        return () => {
            cancelled = true
            clearTimeout(timer)
            window.removeEventListener('online', reconnect)
            document.removeEventListener('visibilitychange', reconnectWhenVisible)
        }
    }, [reconnect])

    const handleRetry = async () => {
        setIsRetrying(true)
        // すぐ失敗しても、押したことが伝わるだけの時間は表示を保つ
        await Promise.all([reconnect(), new Promise((resolve) => setTimeout(resolve, 600))])
        setIsRetrying(false)
    }

    return (
        <div className="flex min-h-dvh items-center justify-center bg-paper text-ink">
            <ErrorState
                headingLevel="h1"
                icon={<OfflineIcon />}
                title="接続できませんでした"
                description="通信環境をご確認ください。つながり次第、自動で再開します。"
                onRetry={() => void handleRetry()}
                isRetrying={isRetrying}
                retryLabel="再試行"
            />
        </div>
    )
}
