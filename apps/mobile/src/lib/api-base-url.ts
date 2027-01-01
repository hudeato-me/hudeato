import Constants from 'expo-constants'
import { Platform } from 'react-native'

const DEFAULT_API_PORT = 8787

// 未設定のときは、開発サーバーを配っているホストの 8787 番につなぐ（実機でも localhost にならない）
const defaultApiBaseUrl = () => {
  const host =
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? window.location.hostname
      : (Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost')
  return `http://${host}:${DEFAULT_API_PORT}`
}

// process.env.EXPO_PUBLIC_* はこの書き方のときだけビルド時に埋め込まれる
const override = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '')

export const apiBaseUrl = override || defaultApiBaseUrl()
