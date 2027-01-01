import { useCallback, useEffect, useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'
import { clampVelocity, DURATION, EASE_IN, fade, SPRING_SURFACE } from '~/lib/motion'
import { colors, CONTENT_MAX_WIDTH, radius, shadow, space } from '~/theme'
import { IconButton } from './IconButton'
import { Text } from './Text'

type SheetProps = {
  visible: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  /** スクロールしても下に残る操作 */
  footer?: React.ReactNode
}

// 指で下げて閉じる距離と速さ
const DISMISS_DISTANCE = 120
const DISMISS_VELOCITY = 600

/** 下から出るシート。背景を押す・下へはらう・閉じるボタンで閉じる。 */
export function Sheet({ visible, onClose, title, children, footer }: SheetProps) {
  // 閉じる動きが終わるまで Modal を残す
  const [isMounted, setMounted] = useState(visible)
  if (visible && !isMounted) setMounted(true)

  const insets = useSafeAreaInsets()
  const { height: windowHeight } = useWindowDimensions()
  const reduceMotion = useReducedMotion()
  const progress = useSharedValue(0)
  const drag = useSharedValue(0)
  const sheetHeight = useSharedValue(windowHeight)
  const unmount = useCallback(() => setMounted(false), [])

  useEffect(() => {
    if (!isMounted) return
    if (visible) {
      drag.value = 0
      progress.value = reduceMotion ? fade(1) : withSpring(1, SPRING_SURFACE)
    } else {
      progress.value = withTiming(0, { duration: DURATION.exit, easing: EASE_IN }, (finished) => {
        if (finished) scheduleOnRN(unmount)
      })
    }
  }, [visible, isMounted, progress, drag, unmount, reduceMotion])

  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .onUpdate((event) => {
      drag.value = Math.max(0, event.translationY)
    })
    .onEnd((event) => {
      const velocity = clampVelocity(event.velocityY)
      const shouldDismiss =
        event.translationY > DISMISS_DISTANCE || event.velocityY > DISMISS_VELOCITY
      // 離した速さをばねに引き継ぐ。途中で掴み直せる
      if (shouldDismiss) {
        drag.value = withSpring(
          sheetHeight.value,
          { ...SPRING_SURFACE, velocity, overshootClamping: true },
          (finished) => {
            if (finished) scheduleOnRN(onClose)
          },
        )
      } else {
        drag.value = withSpring(0, { ...SPRING_SURFACE, velocity })
      }
    })

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: progress.value * (1 - Math.min(1, drag.value / sheetHeight.value)),
  }))
  const sheetStyle = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: progress.value, transform: [{ translateY: drag.value }] }
      : {
          opacity: 1,
          transform: [{ translateY: (1 - progress.value) * sheetHeight.value + drag.value }],
        },
  )

  if (!isMounted) return null

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      {/* Android の Modal は別のウィンドウなので、ジェスチャの根をここにも置く */}
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[styles.scrim, scrimStyle]}>
          <Pressable style={styles.fill} onPress={onClose} accessible={false} />
        </Animated.View>
        <KeyboardAvoidingView
          behavior="padding"
          style={styles.anchor}
          pointerEvents="box-none"
        >
          <Animated.View
            accessibilityViewIsModal
            aria-modal
            onAccessibilityEscape={onClose}
            onLayout={(event) => {
              sheetHeight.value = event.nativeEvent.layout.height
            }}
            style={[styles.sheet, { maxHeight: windowHeight - insets.top - space(6) }, sheetStyle]}
          >
            <GestureDetector gesture={pan}>
              <View style={styles.header} collapsable={false}>
                <View style={styles.grabber} />
                <View style={styles.titleRow}>
                  <Text variant="heading" accessibilityRole="header" style={styles.title}>
                    {title}
                  </Text>
                  <IconButton label="閉じる" icon="x" onPress={onClose} />
                </View>
              </View>
            </GestureDetector>
            <ScrollView
              style={styles.body}
              contentContainerStyle={[
                styles.bodyContent,
                !footer && { paddingBottom: insets.bottom + space(4) },
              ]}
              keyboardShouldPersistTaps="handled"
              bounces={false}
            >
              {children}
            </ScrollView>
            {footer && (
              <View style={[styles.footer, { paddingBottom: insets.bottom + space(3) }]}>
                {footer}
              </View>
            )}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim },
  anchor: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    backgroundColor: colors.paper,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    boxShadow: shadow.overlay,
  },
  header: { paddingTop: space(2) },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.lineStrong,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space(5),
    paddingRight: space(2),
    minHeight: 52,
  },
  title: { flex: 1 },
  body: { flexShrink: 1 },
  bodyContent: { paddingHorizontal: space(5), paddingTop: space(1), gap: space(4) },
  footer: { paddingHorizontal: space(5), paddingTop: space(3), gap: space(2) },
})
