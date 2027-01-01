import { useCallback } from 'react'
import {
  Pressable,
  StyleSheet,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { duration, easing } from '~/theme'

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

export type PressableScaleProps = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>
  children?: React.ReactNode
  /** 押したときの縮み方。大きい面ほど 1 に近づける */
  pressedScale?: number
}

/** 指で触れると少し沈む押しどころ。動きを減らす設定では濃さだけが変わる。 */
export function PressableScale({
  style,
  pressedScale = 0.97,
  onPressIn,
  onPressOut,
  disabled,
  ...props
}: PressableScaleProps) {
  const reduceMotion = useReducedMotion()
  const pressed = useSharedValue(0)

  // 動くスタイルは後から上書きするので、呼び出し側の薄さ（無効状態など）は掛け合わせる
  const { opacity } = StyleSheet.flatten(style) ?? {}
  const baseOpacity = typeof opacity === 'number' ? opacity : 1

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: baseOpacity * (1 - pressed.value * 0.15),
    transform: [{ scale: reduceMotion ? 1 : 1 - pressed.value * (1 - pressedScale) }],
  }), [baseOpacity, pressedScale, reduceMotion])

  const setPressed = useCallback(
    (to: number) => {
      pressed.value = withTiming(to, {
        duration: to ? 80 : duration.base,
        easing: Easing.bezier(...easing.brush),
      })
    },
    [pressed],
  )

  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...props}
      disabled={disabled}
      onPressIn={(event: GestureResponderEvent) => {
        setPressed(1)
        onPressIn?.(event)
      }}
      onPressOut={(event: GestureResponderEvent) => {
        setPressed(0)
        onPressOut?.(event)
      }}
      style={[style, animatedStyle]}
    />
  )
}
