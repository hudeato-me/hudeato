import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated'
import { haptics } from '~/lib/haptics'
import { SPRING_SNAP } from '~/lib/motion'
import { colors, radius, space, TOUCH_TARGET } from '~/theme'
import { Text } from './Text'

type Option<T extends string> = { value: T; label: string }

type SegmentedControlProps<T extends string> = {
  /** VoiceOver が読む、何の選択かの名前 */
  label: string
  options: readonly Option<T>[]
  value: T
  onChange: (value: T) => void
}

const INSET = 4

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: SegmentedControlProps<T>) {
  const reduceMotion = useReducedMotion()
  const [trackWidth, setTrackWidth] = useState(0)
  const segmentWidth = Math.max(0, trackWidth - INSET * 2) / options.length
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  )
  const position = useSharedValue(index)

  useEffect(() => {
    position.value = reduceMotion ? index : withSpring(index, SPRING_SNAP)
  }, [index, position, reduceMotion])

  const thumbStyle = useAnimatedStyle(
    () => ({ transform: [{ translateX: position.value * segmentWidth }] }),
    [segmentWidth],
  )
  // 面の中の白い文字は、面と逆に動かして下の文字と位置をそろえる
  const inkTextStyle = useAnimatedStyle(
    () => ({ transform: [{ translateX: -position.value * segmentWidth }] }),
    [segmentWidth],
  )

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={styles.track}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      {options.map((option) => {
        const isSelected = option.value === value
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected }}
            aria-checked={isSelected}
            style={styles.segment}
            onPress={() => {
              if (isSelected) return
              haptics.selection()
              onChange(option.value)
            }}
          >
            <Text variant="label" tone="muted" align="center" maxFontSizeMultiplier={1.5}>
              {option.label}
            </Text>
          </Pressable>
        )
      })}
      {/* 墨の面がすべり、面の下にある文字だけが白抜きになる */}
      {segmentWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.thumb, { width: segmentWidth }, thumbStyle]}
        >
          <Animated.View
            style={[styles.inkRow, { width: segmentWidth * options.length }, inkTextStyle]}
          >
            {options.map((option) => (
              <View key={option.value} style={styles.segment}>
                <Text variant="label" tone="paper" align="center" maxFontSizeMultiplier={1.5}>
                  {option.label}
                </Text>
              </View>
            ))}
          </Animated.View>
        </Animated.View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: INSET,
    borderRadius: radius.pill,
    backgroundColor: colors.wash,
  },
  thumb: {
    position: 'absolute',
    top: INSET,
    bottom: INSET,
    left: INSET,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    overflow: 'hidden',
  },
  inkRow: { flexDirection: 'row', height: '100%' },
  segment: {
    flex: 1,
    minHeight: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(1),
  },
})
