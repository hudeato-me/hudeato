import { useEffect } from 'react'
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { colors, radius as radii } from '~/theme'

type SkeletonProps = {
  width?: DimensionValue
  height?: DimensionValue
  radius?: number
  style?: StyleProp<ViewStyle>
}

/** 届く前の場所取り。実物と同じ大きさにして、届いたときにレイアウトが動かないようにする。 */
export function Skeleton({
  width = '100%',
  height = 16,
  radius = radii.control,
  style,
}: SkeletonProps) {
  const reduceMotion = useReducedMotion()
  const opacity = useSharedValue(1)

  useEffect(() => {
    if (reduceMotion) return
    opacity.value = withRepeat(
      withTiming(0.45, { duration: 800, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    )
  }, [opacity, reduceMotion])

  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }))

  return (
    <Animated.View
      style={[
        { width, height, borderRadius: radius, backgroundColor: colors.washStrong },
        animatedStyle,
        style,
      ]}
    />
  )
}

/** Skeleton をまとめて包む。VoiceOver には「読み込み中」の1つとして伝える。 */
export function SkeletonRegion({
  children,
  style,
}: {
  children: React.ReactNode
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View
      accessible
      accessibilityLabel="読み込み中"
      accessibilityState={{ busy: true }}
      aria-busy
      style={style}
    >
      {children}
    </View>
  )
}
