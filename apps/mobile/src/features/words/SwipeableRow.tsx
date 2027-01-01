// 左にはらうと「削除」が現れる行。指に1:1で付き、離した速さのまま開くか閉じる。
// はらい切ると、そのまま削除する（取り消しは通知から）。
import { createContext, useCallback, useContext, useRef, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { haptics } from '~/lib/haptics'
import { clampVelocity, DURATION, EASE_OUT, FLING, SPRING_ROW } from '~/lib/motion'
import { colors, space } from '~/theme'
import { Icon } from '~/ui/Icon'
import { Text } from '~/ui/Text'

const ACTION_WIDTH = 88
/** 行の幅のこの割合を越えて引くと、離した時点で削除する */
const FULL_SWIPE_RATIO = 0.55

// 指やマウスではらった直後の「押した」は、行を開く操作ではない
const SwipedContext = createContext<() => boolean>(() => false)
export const useSwipedJustNow = () => useContext(SwipedContext)
const SWIPE_PRESS_GUARD_MS = 250

type OpenRowRegistry = { claim: (close: () => void) => void }
const OpenRowContext = createContext<OpenRowRegistry | null>(null)

/** 開いている行は常に1つ。別の行を開いたら、前の行は閉じる。 */
export function SwipeGroup({ children }: { children: ReactNode }) {
  const openRef = useRef<(() => void) | null>(null)
  const claim = useCallback((close: () => void) => {
    if (openRef.current && openRef.current !== close) openRef.current()
    openRef.current = close
  }, [])
  return <OpenRowContext.Provider value={{ claim }}>{children}</OpenRowContext.Provider>
}

export function SwipeableRow({
  children,
  onDelete,
}: {
  children: ReactNode
  onDelete: () => void
}) {
  const group = useContext(OpenRowContext)
  const x = useSharedValue(0)
  const start = useSharedValue(0)
  const width = useSharedValue(360)
  const isOpen = useSharedValue(false)
  const swipedAt = useRef(0)
  const markSwipe = useCallback(() => {
    swipedAt.current = Date.now()
  }, [])
  const swipedJustNow = useCallback(() => Date.now() - swipedAt.current < SWIPE_PRESS_GUARD_MS, [])

  const close = useCallback(() => {
    isOpen.value = false
    x.value = withSpring(0, SPRING_ROW)
  }, [isOpen, x])
  const claim = useCallback(() => group?.claim(close), [group, close])

  // ばねは止まるまでが長く、赤い面が残って見えるので、出ていくときは時間で切る
  const slideAway = useCallback(() => {
    'worklet'
    x.value = withTiming(
      -width.value,
      { duration: DURATION.exit, easing: EASE_OUT },
      (finished) => {
        if (finished) scheduleOnRN(onDelete)
      },
    )
  }, [onDelete, width, x])

  // はらい切る位置を越えたら、指に手応えを返す
  useAnimatedReaction(
    () => x.value < -width.value * FULL_SWIPE_RATIO,
    (past, previous) => {
      if (previous !== null && past !== previous) scheduleOnRN(haptics.selection)
    },
  )

  const pan = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-10, 10])
    .onStart(() => {
      start.value = x.value
      scheduleOnRN(markSwipe)
      scheduleOnRN(claim)
    })
    .onUpdate((event) => {
      const next = start.value + event.translationX
      // 右には開かない。少しだけ引っかかって戻る
      x.value = next > 0 ? next * 0.15 : Math.max(-width.value, next)
    })
    .onEnd((event) => {
      scheduleOnRN(markSwipe)
      const velocity = clampVelocity(event.velocityX)
      if (x.value < -width.value * FULL_SWIPE_RATIO && event.velocityX <= 0) {
        slideAway()
        return
      }
      const open =
        event.velocityX < -FLING.open ||
        (event.velocityX < FLING.close && x.value < -ACTION_WIDTH / 2)
      isOpen.value = open
      x.value = withSpring(open ? -ACTION_WIDTH : 0, { ...SPRING_ROW, velocity })
    })

  const contentStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  const actionStyle = useAnimatedStyle(() => ({
    width: Math.max(0, -x.value),
    opacity: x.value < 0 ? 1 : 0,
  }))
  const closerStyle = useAnimatedStyle(() => ({ display: x.value < -8 ? 'flex' : 'none' }))

  return (
    <View
      onLayout={(event) => {
        width.value = event.nativeEvent.layout.width
      }}
      style={styles.container}
    >
      <Animated.View style={[styles.action, actionStyle]}>
        <Pressable
          onPress={() => slideAway()}
          // 読み上げとキーボードからは、行の操作として削除できる
          accessible={false}
          focusable={false}
          tabIndex={-1}
          style={styles.actionPress}
        >
          <Icon name="trash-2" size={20} color={colors.paper} />
          <Text variant="caption" tone="paper" numberOfLines={1}>
            削除
          </Text>
        </Pressable>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.content, contentStyle]}>
          <SwipedContext.Provider value={swipedJustNow}>{children}</SwipedContext.Provider>
          {/* 開いている間は、行を押すと閉じるだけにする */}
          <Animated.View style={[StyleSheet.absoluteFill, closerStyle]}>
            <Pressable
              style={styles.fill}
              onPress={close}
              accessibilityLabel="削除の操作を閉じる"
            />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { overflow: 'hidden' },
  content: { backgroundColor: colors.paper },
  fill: { flex: 1 },
  action: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    backgroundColor: colors.danger,
    overflow: 'hidden',
  },
  actionPress: {
    width: ACTION_WIDTH,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1),
  },
})
