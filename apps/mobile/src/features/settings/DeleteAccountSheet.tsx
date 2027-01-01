import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { StyleSheet } from 'react-native'
import { useLocalWork } from '~/features/settings/local-work'
import { authClient } from '~/lib/auth-client'
import { authErrorMessage } from '~/lib/auth-errors'
import { haptics } from '~/lib/haptics'
import { removeUserData } from '~/lib/query-client'
import { useSession } from '~/lib/session'
import { Button } from '~/ui/Button'
import { confirm } from '~/ui/confirm'
import { FormError } from '~/ui/FormError'
import { Sheet } from '~/ui/Sheet'
import { Text } from '~/ui/Text'
import { TextField } from '~/ui/TextField'

/** アカウントを消すシート。何が消えるかを読んでもらい、本人の確認を取る。 */
export function DeleteAccountSheet({
  visible,
  hasPassword,
  isPro,
  onClose,
}: {
  visible: boolean
  hasPassword: boolean
  isPro: boolean
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const { signOut } = useSession()
  const localWork = useLocalWork()
  const [password, setPassword] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [formError, setFormError] = useState('')
  const [isDeleting, setDeleting] = useState(false)

  const [wasVisible, setWasVisible] = useState(visible)
  if (visible !== wasVisible) {
    setWasVisible(visible)
    setPassword('')
    setFieldError('')
    setFormError('')
  }

  const remove = async () => {
    if (isDeleting) return
    setFormError('')
    if (hasPassword && !password) {
      haptics.error()
      setFieldError('パスワードを入力してください')
      return
    }
    setFieldError('')
    // パスワードの入力が無い人には、押し間違いを防ぐ確認を挟む
    if (!hasPassword) {
      const accepted = await confirm({
        title: '本当に削除しますか',
        message: 'この操作は取り消せません。',
        confirmLabel: '削除する',
        destructive: true,
      })
      if (!accepted) return
    }
    haptics.warning()
    setDeleting(true)
    try {
      const result = await authClient.deleteUser(hasPassword ? { password } : {})
      if (result.error) {
        haptics.error()
        setFormError(authErrorMessage(result.error))
        setDeleting(false)
        return
      }
      // この端末の控えと Cookie を消すと、認証の入口がログイン画面へ移す
      localWork.stop()
      queryClient.clear()
      await removeUserData()
      await signOut()
    } catch {
      haptics.error()
      setFormError(authErrorMessage())
      setDeleting(false)
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={isDeleting ? () => {} : onClose}
      title="アカウントの削除"
      footer={
        <>
          <Button
            label="アカウントを削除する"
            loadingLabel="削除しています"
            variant="danger"
            block
            loading={isDeleting}
            onPress={() => void remove()}
          />
          <Button label="やめる" variant="ghost" block disabled={isDeleting} onPress={onClose} />
        </>
      }
    >
      <Text variant="label" tone="soft" style={styles.note}>
        集めた言葉、写真、学習の記録がすべて消えます。元に戻すことはできません。
        {isPro ? '\nPro の契約も解約されます。' : ''}
      </Text>
      {hasPassword && (
        <TextField
          label="確認のためのパスワード"
          value={password}
          onChangeText={setPassword}
          error={fieldError || undefined}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          textContentType="password"
        />
      )}
      <FormError message={formError} />
    </Sheet>
  )
}

const styles = StyleSheet.create({ note: { fontWeight: '400', lineHeight: 24 } })
