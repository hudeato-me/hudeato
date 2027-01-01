import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import { DURATION, EASE_BRUSH } from '~/lib/motion'
import { radius } from '~/theme'

/**
 * これから書かれる行の位置に引く、薄墨の下書き線。
 * 1度だけ引いて止まる（点滅させない）。行の高さは本文と同じにして、書かれても高さが変わらないようにする。
 */
export function DraftLines({
  widths = ['82%'],
  lineHeight = 24,
  quiet = false,
}: {
  widths?: readonly `${number}%`[]
  lineHeight?: number
  /** 同じ画面に何本も引くときは、読み上げを1か所にする */
  quiet?: boolean
}) {
  return (
    <View
      accessibilityLabel={quiet ? undefined : 'AI が意味を書いています'}
      accessible={!quiet}
    >
      {widths.map((width, index) => (
        <View key={index} style={[styles.line, { height: lineHeight }]}>
          <Line width={width} delay={index * 120} />
        </View>
      ))}
    </View>
  )
}

function Line({ width, delay }: { width: `${number}%`; delay: number }) {
  const reduceMotion = useReducedMotion()
  const drawn = useSharedValue(reduceMotion ? 1 : 0)
  useEffect(() => {
    if (!reduceMotion) {
      drawn.value = withDelay(
        delay,
        withTiming(1, { duration: DURATION.stroke, easing: EASE_BRUSH }),
      )
    }
  }, [delay, drawn, reduceMotion])
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: drawn.value }] }))
  return <Animated.View style={[styles.stroke, { width }, style]} />
}

const styles = StyleSheet.create({
  line: { justifyContent: 'center' },
  stroke: {
    height: 2,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(29, 28, 26, 0.12)',
    transformOrigin: 'left center',
  },
})
