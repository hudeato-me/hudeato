import { useCallback, useSyncExternalStore } from 'react'

/** メディアクエリに一致するか。サーバー描画では false。 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** デスクトップの画面構成（サイドバー・サイドパネル・キーボード操作）を使う幅か。 */
export const useIsDesktop = () => useMediaQuery('(min-width: 1024px)')
