import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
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

    return ownerId === userId
}
