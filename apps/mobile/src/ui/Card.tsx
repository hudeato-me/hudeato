import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { haptics } from '~/lib/haptics'
import { colors, radius, shadow, space } from '~/theme'
import { PressableScale, type PressableScaleProps } from './PressableScale'

type CardProps = {
  children: React.ReactNode
  style?: StyleProp<ViewStyle>
  /** 渡すとカード全体が押せる */
  onPress?: PressableScaleProps['onPress']
  accessibilityLabel?: string
  accessibilityHint?: string
}

/** 紙の上に置いた1枚。 */
export function Card({ children, style, onPress, ...accessibility }: CardProps) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>
  return (
    <PressableScale
      {...accessibility}
      pressedScale={0.985}
      onPress={(event) => {
        haptics.press()
        onPress(event)
      }}
      style={[styles.card, style]}
    >
      {children}
    </PressableScale>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.paperRaised,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    padding: space(4),
    boxShadow: shadow.paper,
  },
})
