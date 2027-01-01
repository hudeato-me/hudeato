import AsyncStorage from '@react-native-async-storage/async-storage'
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query'
import { addNetworkStateListener } from 'expo-network'
import { AppState, Platform } from 'react-native'
import { errorStatus } from './api-client'

// 端末に残すキーは、すべて持ち主の userId を含める（別の人のデータを読まない）
const USER_KEY_PREFIXES = [
  'hudeato:query-cache:',
  'hudeato:selected-set:',
  'hudeato:study-outbox:',
  'hudeato:unsent-words:',
  'hudeato:capture-draft:',
] as const

export const queryCacheKey = (userId: string) => `${USER_KEY_PREFIXES[0]}${userId}`
export const selectedSetKey = (userId: string) => `${USER_KEY_PREFIXES[1]}${userId}`
export const studyOutboxKey = (userId: string) => `${USER_KEY_PREFIXES[2]}${userId}`
export const unsentWordsKey = (userId: string) => `${USER_KEY_PREFIXES[3]}${userId}`
export const captureDraftKey = (userId: string) => `${USER_KEY_PREFIXES[4]}${userId}`

const DAY_MS = 1000 * 60 * 60 * 24
export const CACHE_MAX_AGE_MS = DAY_MS * 7
// 保存するデータの形を変えたら上げる（古い保存分を捨てる）
export const CACHE_BUSTER = 'v1'

export const createUserQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        // 端末に保存する期間より短いと、復元した直後に捨てられる
        gcTime: CACHE_MAX_AGE_MS,
        staleTime: 1000 * 60,
        // 4xx は何度送っても変わらないので再試行しない
        retry: (failureCount, error) => {
          const status = errorStatus(error)
          return failureCount < 2 && !(status && status >= 400 && status < 500)
        },
      },
    },
  })

export const createUserPersister = (userId: string) =>
  createAsyncStoragePersister({ storage: AsyncStorage, key: queryCacheKey(userId) })

/** この端末に残したユーザーのデータを消す。keepUserId の分だけ残す。 */
export async function removeUserData(keepUserId?: string) {
  try {
    const keys = await AsyncStorage.getAllKeys()
    const stale = keys.filter((key) =>
      USER_KEY_PREFIXES.some(
        (prefix) => key.startsWith(prefix) && key !== `${prefix}${keepUserId}`,
      ),
    )
    if (stale.length > 0) await AsyncStorage.multiRemove(stale)
  } catch {
    // 保存領域が使えない端末では、残るものも無い
  }
}

// アプリに戻ったときと通信が戻ったときに、古いデータを取り直す（web は既定の検知を使う）
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (status) => focusManager.setFocused(status === 'active'))
  onlineManager.setEventListener((setOnline) => {
    const subscription = addNetworkStateListener((state) => setOnline(state.isConnected !== false))
    return () => subscription.remove()
  })
}
