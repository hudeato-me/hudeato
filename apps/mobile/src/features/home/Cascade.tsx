// 集めた言葉を、紙の上に置いた順に散らして見せる。新しいものほど大きい。
import { memo, useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated'
import { useLandingTarget } from '~/features/words/landing'
import { LandingInk } from '~/features/words/LandingInk'
import { useWordsStores } from '~/features/words/WordsProvider'
import { SPRING_PAPER, SPRING_UI } from '~/lib/motion'
import { colors, space, TOUCH_TARGET } from '~/theme'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'

export const CASCADE_LIMIT = 12
/** 置いていく間隔 */
const PLACE_STEP_MS = 45
/** 文字の大きさに対する行の高さ（着地する紙片の大きさはここから割り出す） */
const LINE_RATIO = 34 / 24

// 並べて置く演出は、そのセットを開いた最初の1回だけ
const placedSets = new Set<string>()

type CascadeWord = { id: string; text: string; isMastered: boolean }

// 言葉ごとに決まる散らし方（描き直しても動かない）
const seedOf = (id: string) => {
  let hash = 0
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) | 0
  return (Math.abs(hash) % 1000) / 1000
}

// 新しいものほど大きく、少しずつ小さくする。同じ大きさが並ばないように揺らす
const sizeOf = (age: number, seed: number) =>
  age === 0 ? 32 : Math.round(25 - Math.min(age, 10) * 0.5 + (seed - 0.5) * 7)

// 筆書体の欧文は字間が広いので詰める
const isLatin = (text: string) => /^[\x20-\u024f]+$/.test(text)

export function Cascade({
  setId,
  words,
  onOpen,
}: {
  setId: string
  /** 新しい順 */
  words: readonly CascadeWord[]
  onOpen: (wordId: string) => void
}) {
  const [animate] = useState(() => !placedSets.has(setId))
  useEffect(() => {
    placedSets.add(setId)
  }, [setId])

  return (
    <View style={styles.cascade}>
      {words.slice(0, CASCADE_LIMIT).map((word, age) => (
        <CascadeItem key={word.id} word={word} age={age} animate={animate} onOpen={onOpen} />
      ))}
    </View>
  )
}

const CascadeItem = memo(function CascadeItem({
  word,
  age,
  animate,
  onOpen,
}: {
  word: CascadeWord
  age: number
  animate: boolean
  onOpen: (wordId: string) => void
}) {
  const { landing } = useWordsStores()
  const { ref, isFlying, justLanded } = useLandingTarget(landing, 'cascade', word.id)
  const reduceMotion = useReducedMotion()
  const seed = seedOf(word.id)
  const size = sizeOf(age, seed)
  const tilt = (seed - 0.5) * 5

  const [delay] = useState(() => (animate && !reduceMotion ? age * PLACE_STEP_MS : null))
  const placed = useSharedValue(delay === null ? 1 : 0)
  useEffect(() => {
    if (delay !== null) placed.value = withDelay(delay, withSpring(1, SPRING_UI))
  }, [delay, placed])

  const settle = useSharedValue(1)
  useEffect(() => {
    if (!justLanded) return
    settle.value = 1.08
    settle.value = withSpring(1, SPRING_PAPER)
  }, [justLanded, settle])

  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, placed.value * 2),
    transform: [
      { translateY: (seed - 0.5) * 10 - (1 - placed.value) * 8 },
      { rotate: `${tilt}deg` },
      { scale: settle.value * (1.06 - placed.value * 0.06) },
    ],
  }))

  return (
    <Animated.View style={[styles.item, style]}>
      <PressableScale
        accessibilityLabel={word.text}
        onPress={() => onOpen(word.id)}
        style={styles.press}
      >
        <LandingInk active={justLanded} />
        <View ref={ref} collapsable={false} style={isFlying && styles.flying}>
          <Text
            font="brush"
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={{
              fontSize: size,
              lineHeight: size * LINE_RATIO,
              letterSpacing: isLatin(word.text) ? -size * 0.05 : 0,
              color: word.isMastered ? colors.inkMuted : colors.ink,
            }}
          >
            {word.text}
          </Text>
        </View>
      </PressableScale>
    </Animated.View>
  )
})

const styles = StyleSheet.create({
  cascade: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: space(2.5),
    rowGap: space(0.5),
  },
  item: { maxWidth: '100%' },
  press: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(1),
  },
  flying: { opacity: 0 },
})
