import { Alert, Platform } from 'react-native'
import { haptics } from '~/lib/haptics'

type ConfirmOptions = {
  title: string
  message?: string
  /** 動作をそのまま書く（「削除する」「ログアウト」） */
  confirmLabel: string
  destructive?: boolean
}

/** 取り消せない操作の前に、OS の確認を出す。 */
export function confirm({ title, message, confirmLabel, destructive }: ConfirmOptions) {
  haptics.warning()
  // Alert は web では何も出さない
  if (Platform.OS === 'web') {
    return Promise.resolve(window.confirm(message ? `${title}\n${message}` : title))
  }
  return new Promise<boolean>((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'やめる', style: 'cancel', onPress: () => resolve(false) },
        {
          text: confirmLabel,
          style: destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    )
  })
}
