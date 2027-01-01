import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { clearCacheHint } from '~/lib/cache-hint'
import { claimUserCache } from '~/lib/query-client'

/**
 * 端末に残ったキャッシュがログイン中の人のものだと確かめられたら true。
 * それまではデータを読む画面を描かない（別の人の言葉が一瞬でも見えないように）。
 */
export function useOwnedCache(userId: string) {
    const queryClient = useQueryClient()
    const [ownerId, setOwnerId] = useState<string | null>(null)

    useEffect(() => {
        let isActive = true
        void claimUserCache(queryClient, userId).then(() => {
            if (isActive) setOwnerId(userId)
        })
        return () => {
            isActive = false
        }
    }, [queryClient, userId])

    const isOwned = ownerId === userId
    // 中身を描いたあと。ここからの骨組みは、いつもの間合いで出す
    useEffect(() => {
        if (isOwned) clearCacheHint()
    }, [isOwned])

    return isOwned
}
