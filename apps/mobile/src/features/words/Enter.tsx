import { useEffect, useState } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { DURATION, EASE_OUT, fade } from '~/lib/motion'

type EnterProps = {
  /** 現れる前のずれ。来た方向に置くと、そこから滑り込む */
  fromX?: number
  fromY?: number
  /** false なら最初から置いてある */
  active?: boolean
  duration?: number
  style?: StyleProp<ViewStyle>
  children: React.ReactNode
}

// reanimated の entering は web で要素が浮いて下と重なるので、出現はここで描く
export function Enter({
  fromX = 0,
  fromY = 0,
  active = true,
  duration = DURATION.enter,
  style,
  children,
}: EnterProps) {
  const reduceMotion = useReducedMotion()
  // 最初に出たときの1回だけ。描き直しで active が変わってもやり直さない
  const [isEntering] = useState(active)
  const progress = useSharedValue(isEntering ? 0 : 1)
  const fades = fromY !== 0

  useEffect(() => {
    if (!isEntering) return
    progress.value = reduceMotion
      ? fade(1, duration)
      : withTiming(1, { duration, easing: EASE_OUT })
  }, [duration, isEntering, progress, reduceMotion])

  const animatedStyle = useAnimatedStyle(() => {
    const rest = reduceMotion ? 0 : 1 - progress.value
    return {
      opacity: fades || reduceMotion ? progress.value : 1,
      transform: [{ translateX: rest * fromX }, { translateY: rest * fromY }],
    }
  })

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
}
