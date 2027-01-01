import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { authClient } from '~/lib/auth-client'
import { authErrorMessage } from '~/lib/auth-errors'
import { haptics } from '~/lib/haptics'
import { webBaseUrl } from '~/lib/web-url'
import { colors, radius, space } from '~/theme'
import { Button } from '~/ui/Button'
import { FormError } from '~/ui/FormError'
import { Icon } from '~/ui/Icon'
import { Sheet } from '~/ui/Sheet'
import { Text } from '~/ui/Text'
import { TextField } from '~/ui/TextField'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** 再設定のメールを頼むシート。新しいパスワードは、メールから開く web の画面で決める。 */
export function ForgotPasswordSheet({
  visible,
  initialEmail,
  onClose,
}: {
  visible: boolean
  initialEmail: string
  onClose: () => void
}) {
  const [email, setEmail] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [formError, setFormError] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [isSending, setSending] = useState(false)

  // 開くたびに、ログイン欄に入れた分から始める
  const [wasVisible, setWasVisible] = useState(visible)
  if (visible !== wasVisible) {
    setWasVisible(visible)
    if (visible) {
      setEmail(initialEmail.trim())
      setFieldError('')
      setFormError('')
      setSentTo('')
    }
  }

  const send = async () => {
    if (isSending) return
    const address = email.trim()
    setFormError('')
    if (!EMAIL_PATTERN.test(address)) {
      haptics.error()
      setFieldError('メールアドレスを入力してください')
      return
    }
    setFieldError('')
    setSending(true)
    try {
      const result = await authClient.requestPasswordReset({
        email: address,
        redirectTo: `${webBaseUrl}/reset-password`,
      })
      if (result.error) {
        haptics.error()
        setFormError(authErrorMessage(result.error))
      } else {
        haptics.success()
        setSentTo(address)
      }
    } catch {
      haptics.error()
      setFormError(authErrorMessage())
    }
    setSending(false)
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="パスワードの再設定"
      footer={
        sentTo ? (
          <Button label="ログインに戻る" block onPress={onClose} />
        ) : (
          <Button
            label="再設定のメールを送る"
            loadingLabel="送っています"
            block
            loading={isSending}
            onPress={() => void send()}
          />
        )
      }
    >
      {sentTo ? (
        <View style={styles.sent} accessibilityLiveRegion="polite">
          <View style={styles.badge}>
            <Icon name="mail" size={26} color={colors.inkSoft} />
          </View>
          <Text variant="heading" align="center">
            メールを確認してください
          </Text>
          {/* 登録の有無は知らせない（他人のアドレスを調べられないように） */}
          <Text variant="label" tone="muted" align="center" style={styles.note}>
            {sentTo} が登録されていれば、再設定のリンクが届きます。迷惑メールのフォルダも確かめてください。
          </Text>
        </View>
      ) : (
        <>
          <Text variant="label" tone="soft" style={styles.note}>
            登録したメールアドレスに、新しいパスワードを決めるためのリンクを送ります。
          </Text>
          <TextField
            label="メールアドレス"
            value={email}
            onChangeText={setEmail}
            error={fieldError || undefined}
            inputMode="email"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="send"
            onSubmitEditing={() => void send()}
          />
          <FormError message={formError} />
        </>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  sent: { alignItems: 'center', gap: space(3), paddingVertical: space(4) },
  badge: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.wash,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { fontWeight: '400' },
})
