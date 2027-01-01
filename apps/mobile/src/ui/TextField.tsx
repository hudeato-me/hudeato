import { useState } from 'react'
import {
  Platform,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
  type TextStyle,
} from 'react-native'
import { colors, radius, space } from '~/theme'
import { Icon } from './Icon'
import { Text } from './Text'

export type TextFieldProps = TextInputProps & {
  label: string
  /** 見出しを出さない（VoiceOver には読ませる） */
  hideLabel?: boolean
  hint?: string
  error?: string
  leading?: React.ReactNode
  trailing?: React.ReactNode
  ref?: React.Ref<TextInput>
}

export function TextField({
  label,
  hideLabel,
  hint,
  error,
  leading,
  trailing,
  multiline,
  style,
  onFocus,
  onBlur,
  ref,
  ...props
}: TextFieldProps) {
  const [isFocused, setFocused] = useState(false)

  return (
    <View style={styles.field}>
      {!hideLabel && (
        <Text variant="label" tone="soft" aria-hidden accessibilityElementsHidden>
          {label}
        </Text>
      )}
      <View
        style={[
          styles.box,
          isFocused && styles.focused,
          !!error && styles.invalid,
          multiline && styles.multilineBox,
        ]}
      >
        {leading}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.inkMuted}
          selectionColor={colors.accent}
          cursorColor={colors.accent}
          maxFontSizeMultiplier={1.6}
          multiline={multiline}
          {...props}
          onFocus={(event) => {
            setFocused(true)
            onFocus?.(event)
          }}
          onBlur={(event) => {
            setFocused(false)
            onBlur?.(event)
          }}
          style={[styles.input, multiline && styles.multilineInput, webNoOutline, style]}
        />
        {trailing}
      </View>
      {error ? (
        <View style={styles.message} accessibilityLiveRegion="polite">
          <Icon name="alert-circle" size={14} color={colors.danger} />
          <Text variant="caption" tone="danger" style={styles.messageText}>
            {error}
          </Text>
        </View>
      ) : (
        hint && (
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        )
      )}
    </View>
  )
}

// web では枠の色でフォーカスを示すので、入力欄そのものの輪郭は出さない
const webNoOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null

const styles = StyleSheet.create({
  field: { gap: space(1.5) },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 52,
    paddingHorizontal: space(4),
    borderRadius: radius.control,
    backgroundColor: colors.paperRaised,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
  },
  focused: { borderColor: colors.accent },
  invalid: { borderColor: colors.danger },
  multilineBox: { alignItems: 'flex-start' },
  input: {
    flex: 1,
    // 16 未満だと iOS の web で拡大される
    fontSize: 16,
    color: colors.ink,
    paddingVertical: space(3),
  },
  multilineInput: { minHeight: 96, textAlignVertical: 'top' },
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: space(1.5) },
  messageText: { flex: 1 },
})
