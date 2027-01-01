import { useEffect } from 'react'
import { StyleSheet } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { DURATION, EASE_OUT, fade } from '~/lib/motion'
import { radius, space } from '~/theme'

/**
 * 紙片が着いた言葉の下に、墨が一度だけ広がって紙に沈む。言葉を包む要素の中に置く。
 */
export function LandingInk({ active }: { active: boolean }) {
  const reduceMotion = useReducedMotion()
  const ink = useSharedValue(0)
  const spread = useSharedValue(1)

  useEffect(() => {
    if (!active) return
    ink.value = withSequence(fade(1, 60), fade(0, DURATION.sink * 2.5))
    if (reduceMotion) return
    spread.value = 0.86
    spread.value = withTiming(1.08, { duration: DURATION.stroke, easing: EASE_OUT })
  }, [active, ink, spread, reduceMotion])

  const style = useAnimatedStyle(() => ({
    opacity: ink.value,
    transform: [{ scale: spread.value }],
  }))
  return <Animated.View pointerEvents="none" style={[styles.ink, style]} />
}

const styles = StyleSheet.create({
  ink: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: -space(2),
    right: -space(2),
    borderRadius: radius.pill,
    backgroundColor: 'rgba(29, 28, 26, 0.09)',
    opacity: 0,
  },
})
