import { useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type TextInput,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ForgotPasswordSheet } from '~/features/auth/ForgotPasswordSheet'
import { GoogleSignIn } from '~/features/auth/GoogleSignIn'
import { useAuthConfig } from '~/features/auth/use-auth-config'
import { authErrorMessage } from '~/lib/auth-errors'
import { authClient } from '~/lib/auth-client'
import { haptics } from '~/lib/haptics'
import { useSession } from '~/lib/session'
import { colors, SCREEN_PADDING, space, TOUCH_TARGET } from '~/theme'
import { BrushStroke } from '~/ui/BrushStroke'
import { Button } from '~/ui/Button'
import { FormError } from '~/ui/FormError'
import { IconButton } from '~/ui/IconButton'
import { SegmentedControl } from '~/ui/SegmentedControl'
import { Text } from '~/ui/Text'
import { TextField } from '~/ui/TextField'

type Mode = 'login' | 'signup'

const MODES = [
  { value: 'login', label: 'ログイン' },
  { value: 'signup', label: '新規登録' },
] as const

const MIN_PASSWORD_LENGTH = 8
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type FieldErrors = { email?: string; password?: string }

export default function LoginScreen() {
  const { retry } = useSession()
  const authConfig = useAuthConfig()
  const [isResetOpen, setResetOpen] = useState(false)
  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isPasswordVisible, setPasswordVisible] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setSubmitting] = useState(false)
  const emailRef = useRef<TextInput>(null)
  const passwordRef = useRef<TextInput>(null)

  const changeMode = (next: Mode) => {
    setMode(next)
    setFieldErrors({})
    setFormError('')
  }

  const submit = async () => {
    if (isSubmitting) return
    const trimmedEmail = email.trim()
    const errors: FieldErrors = {
      email: EMAIL_PATTERN.test(trimmedEmail) ? undefined : 'メールアドレスを入力してください',
      password:
        password.length >= MIN_PASSWORD_LENGTH
          ? undefined
          : `パスワードは${MIN_PASSWORD_LENGTH}文字以上です`,
    }
    setFieldErrors(errors)
    setFormError('')
    if (errors.email || errors.password) {
      haptics.error()
      return
    }

    setSubmitting(true)
    try {
      const result =
        mode === 'signup'
          ? await authClient.signUp.email({
              email: trimmedEmail,
              password,
              name: name.trim() || trimmedEmail.split('@')[0]!,
            })
          : await authClient.signIn.email({ email: trimmedEmail, password })
      if (result.error) {
        haptics.error()
        setFormError(authErrorMessage(result.error))
        setSubmitting(false)
        return
      }
      haptics.success()
      // ログイン状態が届くと、入口がこの画面を閉じる。それまでボタンは待ちのままにする
      await retry()
    } catch {
      haptics.error()
      setFormError(authErrorMessage())
    }
    setSubmitting(false)
  }

  const isSignup = mode === 'signup'

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <View style={styles.form}>
            <View style={styles.hero}>
              <Text font="brush" align="center" accessibilityRole="header" style={styles.wordmark}>
                hudeato
              </Text>
              <BrushStroke width={132} />
              <Text variant="label" tone="muted" align="center" style={styles.tagline}>
                出会った言葉を、出会った場所と一緒に。
              </Text>
            </View>

            <SegmentedControl
              label="ログインか新規登録か"
              options={MODES}
              value={mode}
              onChange={changeMode}
            />

            {isSignup && (
              <TextField
                label="名前"
                hint="空欄なら、メールアドレスから付けます"
                value={name}
                onChangeText={setName}
                autoComplete="name"
                textContentType="name"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => emailRef.current?.focus()}
              />
            )}
            <TextField
              ref={emailRef}
              label="メールアドレス"
              placeholder="you@example.com"
              value={email}
              onChangeText={setEmail}
              error={fieldErrors.email}
              inputMode="email"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              // 自動入力がパスワードの保存先を見つけられるように username にする
              autoComplete="username"
              textContentType="username"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            <TextField
              ref={passwordRef}
              label="パスワード"
              hint={isSignup ? `${MIN_PASSWORD_LENGTH}文字以上` : undefined}
              value={password}
              onChangeText={setPassword}
              error={fieldErrors.password}
              secureTextEntry={!isPasswordVisible}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              textContentType={isSignup ? 'newPassword' : 'password'}
              returnKeyType="go"
              onSubmitEditing={() => void submit()}
              trailing={
                <IconButton
                  label={isPasswordVisible ? 'パスワードを隠す' : 'パスワードを表示'}
                  icon={isPasswordVisible ? 'eye-off' : 'eye'}
                  color={colors.inkMuted}
                  onPress={() => setPasswordVisible((visible) => !visible)}
                  style={styles.reveal}
                />
              }
            />

            {authConfig.passwordReset && !isSignup && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setResetOpen(true)}
                style={styles.forgot}
              >
                <Text variant="label" tone="muted" style={styles.forgotText}>
                  パスワードを忘れたとき
                </Text>
              </Pressable>
            )}

            <FormError message={formError} />

            <Button
              label={isSignup ? '登録して始める' : 'ログイン'}
              loadingLabel={isSignup ? '登録しています' : 'ログインしています'}
              size="lg"
              block
              loading={isSubmitting}
              onPress={() => void submit()}
              style={styles.submit}
            />
            {authConfig.google && <GoogleSignIn />}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <ForgotPasswordSheet
        visible={isResetOpen}
        initialEmail={email}
        onClose={() => setResetOpen(false)}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  fill: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: SCREEN_PADDING },
  form: { width: '100%', maxWidth: 400, alignSelf: 'center', gap: space(4) },
  hero: { alignItems: 'center', gap: space(2), marginBottom: space(4) },
  wordmark: { fontSize: 44, lineHeight: 60 },
  tagline: { fontWeight: '400', marginTop: space(2) },
  reveal: { marginRight: -space(3) },
  forgot: {
    alignSelf: 'flex-end',
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    marginTop: -space(2),
    marginBottom: -space(2),
  },
  forgotText: { textDecorationLine: 'underline', fontWeight: '400' },
  submit: { marginTop: space(2) },
})
