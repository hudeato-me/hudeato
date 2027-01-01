import { useRef, useState } from 'react'
import { type TextInput } from 'react-native'
import { authClient } from '~/lib/auth-client'
import { authErrorMessage } from '~/lib/auth-errors'
import { haptics } from '~/lib/haptics'
import { Button } from '~/ui/Button'
import { FormError } from '~/ui/FormError'
import { Sheet } from '~/ui/Sheet'
import { TextField } from '~/ui/TextField'
import { useToast } from '~/ui/Toast'

const MIN_LENGTH = 8

export function ChangePasswordSheet({
  visible,
  onClose,
}: {
  visible: boolean
  onClose: () => void
}) {
  const toast = useToast()
  const [currentPassword, setCurrent] = useState('')
  const [newPassword, setNew] = useState('')
  const [errors, setErrors] = useState<{ current?: string; next?: string }>({})
  const [formError, setFormError] = useState('')
  const [isSaving, setSaving] = useState(false)
  const nextRef = useRef<TextInput>(null)

  // 閉じたら、入力したパスワードは残さない
  const [wasVisible, setWasVisible] = useState(visible)
  if (visible !== wasVisible) {
    setWasVisible(visible)
    setCurrent('')
    setNew('')
    setErrors({})
    setFormError('')
  }

  const save = async () => {
    if (isSaving) return
    const next = {
      current: currentPassword ? undefined : '今のパスワードを入力してください',
      next:
        newPassword.length >= MIN_LENGTH ? undefined : `パスワードは${MIN_LENGTH}文字以上です`,
    }
    setErrors(next)
    setFormError('')
    if (next.current || next.next) {
      haptics.error()
      return
    }
    setSaving(true)
    try {
      const result = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      })
      if (result.error) {
        haptics.error()
        setFormError(authErrorMessage(result.error))
      } else {
        onClose()
        toast.show({
          tone: 'success',
          message: 'パスワードを変えました。ほかの端末はログアウトされます',
        })
      }
    } catch {
      haptics.error()
      setFormError(authErrorMessage())
    }
    setSaving(false)
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="パスワードを変える"
      footer={
        <Button
          label="変更する"
          loadingLabel="変更しています"
          block
          loading={isSaving}
          onPress={() => void save()}
        />
      }
    >
      <TextField
        label="今のパスワード"
        value={currentPassword}
        onChangeText={setCurrent}
        error={errors.current}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => nextRef.current?.focus()}
      />
      <TextField
        ref={nextRef}
        label="新しいパスワード"
        hint={`${MIN_LENGTH}文字以上`}
        value={newPassword}
        onChangeText={setNew}
        error={errors.next}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={() => void save()}
      />
      <FormError message={formError} />
    </Sheet>
  )
}
