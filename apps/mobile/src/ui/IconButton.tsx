import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native'
import { haptics } from '~/lib/haptics'
import { colors, radius, TOUCH_TARGET } from '~/theme'
import { Icon, type IconName } from './Icon'
import { PressableScale, type PressableScaleProps } from './PressableScale'

export type IconButtonProps = Omit<PressableScaleProps, 'children' | 'style'> & {
  /** VoiceOver が読む名前 */
  label: string
  icon: IconName
  color?: string
  /** 丸い下地を付ける */
  filled?: boolean
  style?: StyleProp<ViewStyle>
}

export function IconButton({
  label,
  icon,
  color = colors.ink,
  filled,
  onPress,
  style,
  ...props
}: IconButtonProps) {
  return (
    <PressableScale
      {...props}
      pressedScale={0.9}
      accessibilityLabel={label}
      onPress={(event) => {
        haptics.press()
        onPress?.(event)
      }}
      style={[styles.button, filled && styles.filled, style]}
    >
      <Icon name={icon} color={color} />
    </PressableScale>
  )
}

const styles = StyleSheet.create({
  button: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filled: { backgroundColor: colors.wash },
})
