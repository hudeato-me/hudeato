import { useSyncExternalStore } from 'react'

const subscribeNever = () => () => {}

/** ハイドレーションが済み、document を触れる状態か。 */
export const useIsClient = () =>
  useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  )
