import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { getQueryClient, persistUserCache } from '~/lib/query-client'

/**
 * 取得とその控えを使う画面（アプリ・ログイン・再設定）を包む。
 * ルートに置くと、取得をしない公開ページにも載ってしまうので、使う画面の側で包む
 */
export function QueryProvider({ children }: { children: ReactNode }) {
    const [queryClient] = useState(getQueryClient)

    useEffect(() => {
        persistUserCache(queryClient)
    }, [queryClient])

    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
