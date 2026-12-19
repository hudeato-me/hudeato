import { useRouter } from '@tanstack/react-router'
import { motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { haptic } from '~/lib/haptic'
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
        haptic('light')
        setIsRetrying(true)
        // すぐ失敗しても、押したことが伝わるだけの時間は表示を保つ
        await Promise.all([reconnect(), new Promise((resolve) => setTimeout(resolve, 600))])
        setIsRetrying(false)
    }

    return (
        <div className="min-h-dvh flex items-center justify-center bg-white px-6 text-black/80">
            <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                className="w-full max-w-[320px] flex flex-col items-center text-center"
            >
                <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-black/5 text-black/50">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7" aria-hidden="true">
                        <path d="M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-5-2.7M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 10.7 5M8.5 16.1a5 5 0 0 1 7 0M12 20h.01M3 3l18 18" />
                    </svg>
                </div>
                <div role="alert">
                    <h1 className="text-[1.1rem] font-semibold">接続できませんでした</h1>
                    <p className="mt-2 text-[0.875rem] leading-relaxed text-black/55">
                        通信環境をご確認ください。
                        <br />
                        つながり次第、自動で再開します。
                    </p>
                </div>
                <button
                    type="button"
                    onClick={handleRetry}
                    disabled={isRetrying}
                    className="mt-7 h-12 w-full rounded-full bg-black text-white text-[14px] font-medium active:scale-[0.98] transition disabled:opacity-60"
                >
                    {isRetrying ? '接続しています...' : '再試行'}
                </button>
            </motion.div>
        </div>
    )
}
