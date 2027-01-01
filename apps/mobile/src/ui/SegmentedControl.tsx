import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { haptics } from '~/lib/haptics'
import { colors, duration, easing, radius, shadow, space, TOUCH_TARGET } from '~/theme'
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
    position.value = withTiming(index, {
      duration: reduceMotion ? 0 : duration.base,
      easing: Easing.bezier(...easing.brush),
    })
  }, [index, position, reduceMotion])

  const thumbStyle = useAnimatedStyle(
    () => ({ transform: [{ translateX: position.value * segmentWidth }] }),
    [segmentWidth],
  )

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={styles.track}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      {segmentWidth > 0 && (
        <Animated.View style={[styles.thumb, { width: segmentWidth }, thumbStyle]} />
      )}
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
            <Text
              variant="label"
              tone={isSelected ? 'ink' : 'muted'}
              align="center"
              maxFontSizeMultiplier={1.5}
            >
              {option.label}
            </Text>
          </Pressable>
        )
      })}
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
    backgroundColor: colors.paperRaised,
    boxShadow: shadow.paper,
  },
  segment: {
    flex: 1,
    minHeight: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(2),
  },
})
