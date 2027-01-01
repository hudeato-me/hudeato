import { useState, type Ref } from 'react'
import { LuEye, LuEyeOff } from 'react-icons/lu'
import { IconButton } from '~/components/ui/IconButton'
import { TextField, type TextFieldProps } from '~/components/ui/TextField'

/** 表示を切り替えられるパスワード欄 */
export function PasswordField({
  ref,
  ...props
}: Omit<TextFieldProps, 'type' | 'trailing'> & { ref?: Ref<HTMLInputElement> }) {
  const [isVisible, setVisible] = useState(false)
  return (
    <TextField
      ref={ref}
      type={isVisible ? 'text' : 'password'}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      trailing={
        <IconButton
          size="sm"
          label={isVisible ? 'パスワードを隠す' : 'パスワードを表示する'}
          icon={isVisible ? <LuEyeOff /> : <LuEye />}
          aria-pressed={isVisible}
          onClick={() => setVisible((current) => !current)}
        />
      }
      {...props}
    />
  )
}
