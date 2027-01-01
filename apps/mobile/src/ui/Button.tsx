import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { haptics } from '~/lib/haptics'
import { colors, radius, space, TOUCH_TARGET } from '~/theme'
import { Icon, type IconName } from './Icon'
import { PressableScale, type PressableScaleProps } from './PressableScale'
import { Text } from './Text'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

export type ButtonProps = Omit<PressableScaleProps, 'children' | 'style'> & {
  /** 動作をそのまま書く（「集める」「保存」） */
  label: string
  variant?: Variant
  size?: Size
  /** 親の幅いっぱいに広げる */
  block?: boolean
  loading?: boolean
  loadingLabel?: string
  icon?: IconName
  /** 押したときの触覚を鳴らさない */
  silent?: boolean
  style?: StyleProp<ViewStyle>
}

const FOREGROUND: Record<Variant, string> = {
  primary: colors.paper,
  secondary: colors.ink,
  ghost: colors.inkSoft,
  danger: colors.danger,
}

export function Button({
  label,
  variant = 'primary',
  size = 'md',
  block,
  loading,
  loadingLabel,
  icon,
  silent,
  disabled,
  onPress,
  style,
  ...props
}: ButtonProps) {
  const isInactive = disabled || loading
  const foreground = FOREGROUND[variant]
  const text = loading ? (loadingLabel ?? label) : label

  return (
    <PressableScale
      {...props}
      disabled={isInactive}
      accessibilityLabel={text}
      accessibilityState={{ disabled: !!isInactive, busy: !!loading }}
      onPress={(event) => {
        if (!silent) haptics.press()
        onPress?.(event)
      }}
      style={[
        styles.base,
        styles[size],
        styles[variant],
        block ? styles.block : styles.inline,
        disabled && !loading && styles.disabled,
        style,
      ]}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator size="small" color={foreground} />
        ) : (
          icon && <Icon name={icon} size={18} color={foreground} />
        )}
        <Text
          variant={size === 'lg' ? 'body' : 'label'}
          maxFontSizeMultiplier={1.6}
          style={[styles.label, { color: foreground }]}
        >
          {text}
        </Text>
      </View>
    </PressableScale>
  )
}

const styles = StyleSheet.create({
  base: {
    minHeight: TOUCH_TARGET,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  sm: { paddingHorizontal: space(4), paddingVertical: space(2) },
  md: { minHeight: 48, paddingHorizontal: space(5), paddingVertical: space(2.5) },
  lg: { minHeight: 54, paddingHorizontal: space(6), paddingVertical: space(3) },
  primary: { backgroundColor: colors.ink },
  secondary: { backgroundColor: colors.paperRaised, borderColor: colors.lineStrong },
  ghost: {},
  danger: { backgroundColor: colors.dangerSoft },
  block: { alignSelf: 'stretch' },
  inline: { alignSelf: 'center' },
  disabled: { opacity: 0.4 },
  content: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  label: { fontWeight: '500', textAlign: 'center', flexShrink: 1 },
})
