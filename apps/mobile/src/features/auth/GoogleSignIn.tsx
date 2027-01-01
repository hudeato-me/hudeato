import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { authClient } from '~/lib/auth-client'
import { authErrorMessage } from '~/lib/auth-errors'
import { haptics } from '~/lib/haptics'
import { useSession } from '~/lib/session'
import { colors, space } from '~/theme'
import { Button } from '~/ui/Button'
import { FormError } from '~/ui/FormError'
import { Text } from '~/ui/Text'

// パスワードで登録した人は Google と自動では結び付けないので、理由の分からない失敗には行き先を添える
const UNFINISHED =
  'Google でのログインは完了していません。同じメールアドレスをパスワードで登録している場合は、パスワードでログインしてください。'

// web はブラウザごと移動して戻るので、戻り先は絶対 URL にする
const callback = (path: string) =>
  Platform.OS === 'web' ? `${window.location.origin}${path}` : path

export function GoogleSignIn() {
  const { retry } = useSession()
  const { error } = useLocalSearchParams<{ error?: string }>()
  const [notice, setNotice] = useState(error ? UNFINISHED : '')
  const [formError, setFormError] = useState('')
  const [isSigningIn, setSigningIn] = useState(false)

  const signIn = async () => {
    setNotice('')
    setFormError('')
    setSigningIn(true)
    try {
      const result = await authClient.signIn.social({
        provider: 'google',
        callbackURL: callback('/'),
        errorCallbackURL: callback('/login'),
      })
      if (result.error) {
        haptics.error()
        setFormError(authErrorMessage(result.error))
        setSigningIn(false)
        return
      }
      // web はここで Google へ移動する
      if (Platform.OS === 'web') return
      // ネイティブはアプリ内ブラウザが閉じてから戻る。失敗の理由は受け取れない
      const session = await authClient.getSession()
      if (session.data?.user) {
        haptics.success()
        await retry()
      } else {
        setNotice(UNFINISHED)
      }
    } catch {
      haptics.error()
      setFormError(authErrorMessage())
    }
    setSigningIn(false)
  }

  return (
    <View style={styles.container}>
      <View style={styles.divider} aria-hidden accessibilityElementsHidden>
        <View style={styles.rule} />
        <Text variant="caption" tone="muted">
          または
        </Text>
        <View style={styles.rule} />
      </View>
      <FormError message={formError} />
      {notice !== '' && (
        <Text variant="caption" tone="soft" accessibilityLiveRegion="polite" style={styles.notice}>
          {notice}
        </Text>
      )}
      <Button
        label="Google で続ける"
        loadingLabel="Google を開いています"
        variant="secondary"
        size="lg"
        block
        loading={isSigningIn}
        onPress={() => void signIn()}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { gap: space(3) },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong },
  notice: { textAlign: 'center' },
})
