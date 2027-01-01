import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { useToast } from '~/ui/Toast'
import { removeUserData } from './query-client'
import { useSession } from './session'

/** ログアウトして、この端末に残したデータを消す。画面の移動は認証の入口が行う。 */
export function useLogout() {
  const queryClient = useQueryClient()
  const { signOut } = useSession()
  const toast = useToast()
  const [isLoggingOut, setLoggingOut] = useState(false)

  /** beforeRemove は、端末のデータを消す直前に呼ぶ（書き戻しを止める） */
  const logout = useCallback(async (beforeRemove?: () => void) => {
    setLoggingOut(true)
    if (!(await signOut())) {
      setLoggingOut(false)
      toast.show({
        tone: 'danger',
        message: 'ログアウトできませんでした。通信環境を確認してください',
      })
      return
    }
    beforeRemove?.()
    queryClient.clear()
    await removeUserData()
  }, [queryClient, signOut, toast])

  return { logout, isLoggingOut }
}
