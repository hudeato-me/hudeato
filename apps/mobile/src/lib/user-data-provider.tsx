import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { useEffect, useState, type ReactNode } from 'react'
import {
  CACHE_BUSTER,
  CACHE_MAX_AGE_MS,
  createUserPersister,
  createUserQueryClient,
  removeUserData,
} from './query-client'

/**
 * ログイン中の1人分のキャッシュ。QueryClient も保存先も userId ごとに作り直すので、
 * 別の人のデータは画面にも出ない。呼び出し側は key={userId} を付ける。
 */
export function UserDataProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [queryClient] = useState(createUserQueryClient)
  const [persister] = useState(() => createUserPersister(userId))

  useEffect(() => {
    void removeUserData(userId)
  }, [userId])

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister, maxAge: CACHE_MAX_AGE_MS, buster: CACHE_BUSTER }}
    >
      {children}
    </PersistQueryClientProvider>
  )
}
