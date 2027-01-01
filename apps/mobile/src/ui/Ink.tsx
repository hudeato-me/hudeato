// 墨の線。線は左から右へ引き、進み具合も左からのびる。
import { useState } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { colors, radius } from '~/theme'

// 起筆で少し押さえ、右へ引いて払う一画
const UNDERLINE =
  'M3 8.2C2 6.2 5 4.6 11 4.8C48 4.4 104 3.2 158 2.9C178 2.8 192 3.3 197 4.4C199 5 196 5.8 190 6C150 6.6 92 8.4 40 9.3C22 9.7 7 10.6 3 8.2ZM168 7.1L196 6.3L188 7.3L169 7.9Z'

/**
 * progress（0〜1）に合わせて、中身を左から見せていく。
 * 枠と中身を逆向きにずらすので、transform だけで切り抜ける。
 */
export function InkReveal({
  progress,
  children,
  style,
}: {
  progress: SharedValue<number>
  children: React.ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const [width, setWidth] = useState(0)
  const frameStyle = useAnimatedStyle(
    () => ({
      opacity: progress.value > 0 ? 1 : 0,
      transform: [{ translateX: -(1 - progress.value) * width }],
    }),
    [width],
  )
  const contentStyle = useAnimatedStyle(
    () => ({ transform: [{ translateX: (1 - progress.value) * width }] }),
    [width],
  )
  return (
    <View style={style} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Animated.View style={[styles.frame, frameStyle]}>
        <Animated.View style={contentStyle}>{children}</Animated.View>
      </Animated.View>
    </View>
  )
}

/** 言葉の下に引く一画。幅は親に合わせる。飾りなので読み上げない。 */
export function Underline({ color = colors.ink, height = 10 }: { color?: string; height?: number }) {
  return (
    <Svg
      width="100%"
      height={height}
      viewBox="0 0 200 12"
      preserveAspectRatio="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Path d={UNDERLINE} fill={color} />
    </Svg>
  )
}

/** 進み具合の細い線。値は共有値で渡し、左を起点にのびる。 */
export function InkProgress({
  progress,
  label,
  now,
  max,
  height = 3,
}: {
  progress: SharedValue<number>
  label: string
  now: number
  max: number
  height?: number
}) {
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }))
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max, now }}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={now}
      style={[styles.track, { height }]}
    >
      <Animated.View style={[styles.fill, fillStyle]} />
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  track: { backgroundColor: colors.washStrong, borderRadius: radius.pill, overflow: 'hidden' },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.ink,
    transformOrigin: 'left center',
  },
})
