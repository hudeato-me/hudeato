import type { PresetExample } from '@hudeato/schema'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated'
import { haptics } from '~/lib/haptics'
import { DURATION, fade, SPRING_PAPER } from '~/lib/motion'
import { colors, radius, shadow, space } from '~/theme'
import { PhraseText } from '~/ui/PhraseText'
import { Text } from '~/ui/Text'

const PERSPECTIVE = 900
// めくっている途中の面にさす影の濃さ
const SHADE = 0.1

// 筆の書体の欧字は字間が広いので詰める
const isLatin = (text: string) => /^[\x20-\x7e]+$/.test(text)

/** 例の言葉の札。触ると裏返り、意味と例文が出る。 */
export function FlipCard({ example }: { example: PresetExample }) {
  const reduceMotion = useReducedMotion()
  const [isFlipped, setFlipped] = useState(false)
  const turn = useSharedValue(0)

  const frontStyle = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: 1 - turn.value }
      : {
          opacity: turn.value < 0.5 ? 1 : 0,
          transform: [{ perspective: PERSPECTIVE }, { rotateY: `${turn.value * 180}deg` }],
        },
  )
  const backStyle = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: turn.value }
      : {
          opacity: turn.value < 0.5 ? 0 : 1,
          transform: [{ perspective: PERSPECTIVE }, { rotateY: `${(turn.value - 1) * 180}deg` }],
        },
  )
  // 紙が立つほど光が当たらなくなる
  const shadeStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 0 : Math.max(0, Math.sin(turn.value * Math.PI)) * SHADE,
  }))

  const flip = () => {
    const next = !isFlipped
    haptics.selection()
    setFlipped(next)
    turn.value = reduceMotion
      ? fade(next ? 1 : 0, DURATION.exit)
      : withSpring(next ? 1 : 0, SPRING_PAPER)
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        isFlipped ? `${example.text}。${example.meaning}。${example.example ?? ''}` : example.text
      }
      accessibilityHint={isFlipped ? '表に戻します' : '意味を見ます'}
      onPress={flip}
    >
      {/* 裏の中身で高さを決めるので、裏返しても下が動かない */}
      <Animated.View style={[styles.face, backStyle]}>
        <PhraseText>{example.meaning}</PhraseText>
        {example.example && (
          <Text variant="caption" tone="muted" phrases>
            {example.example}
          </Text>
        )}
        <Animated.View pointerEvents="none" style={[styles.shade, shadeStyle]} />
      </Animated.View>
      <Animated.View style={[styles.face, styles.front, frontStyle]}>
        <Text
          variant="display"
          font="brush"
          align="center"
          numberOfLines={1}
          adjustsFontSizeToFit
          style={isLatin(example.text) && styles.latin}
        >
          {example.text}
        </Text>
        <View style={styles.corner}>
          <Text variant="caption" tone="muted">
            裏を見る
          </Text>
        </View>
        <Animated.View pointerEvents="none" style={[styles.shade, shadeStyle]} />
      </Animated.View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  face: {
    minHeight: 120,
    justifyContent: 'center',
    gap: space(1),
    paddingHorizontal: space(5),
    paddingVertical: space(4),
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paperRaised,
    boxShadow: shadow.paper,
    backfaceVisibility: 'hidden',
  },
  latin: { letterSpacing: -1.6 },
  front: { ...StyleSheet.absoluteFillObject, alignItems: 'stretch' },
  corner: { position: 'absolute', right: space(4), bottom: space(2) },
  shade: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radius.card,
    backgroundColor: colors.ink,
  },
})
