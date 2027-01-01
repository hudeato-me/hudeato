import { useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated'
import { colors, radius, space, typography } from '~/theme'
import { Icon } from '~/ui/Icon'
import { InkReveal, Underline } from '~/ui/Ink'
import { PressableScale } from '~/ui/PressableScale'
import { MAX_SCALE, Text } from '~/ui/Text'

/**
 * asking: まだ答えていない / correct: 正解の選択肢 / wrong: 選んで外れた / rest: そのほか
 */
export type ChoiceState = 'asking' | 'correct' | 'wrong' | 'rest'

export function ChoiceButton({
  text,
  counterpart,
  isWord,
  index,
  state,
  ink,
  shake,
  onPress,
}: {
  text: string
  /** 何の言葉（意味）だったか。答えた後に見せる */
  counterpart: string
  /** 集めた言葉そのものは言葉の書体で見せる */
  isWord: boolean
  index: number
  state: ChoiceState
  /** 正解に墨が入る進み具合 */
  ink: SharedValue<number>
  /** 不正解のときに首を振る */
  shake: SharedValue<number>
  onPress: () => void
}) {
  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: state === 'wrong' ? shake.value : 0 }],
  }))
  // 正解の下地と印は、線を引くのと一緒に現れる
  const inkStyle = useAnimatedStyle(() => ({ opacity: ink.value }))
  // 意味の選択肢は、使える幅に合わせて句読点の切れ目で折る
  const isRevealed = state !== 'asking'
  const isLong = text.length > LONG_CHOICE_LENGTH
  const meaningStyle = isLong ? styles.meaningLong : styles.meaning
  const [width, setWidth] = useState(0)
  const { fontScale } = useWindowDimensions()
  const meaningWidth =
    width > 0 ? width / (meaningStyle.fontSize * Math.min(fontScale, MAX_TEXT_SCALE)) : true
  const [counterpartWidth, setCounterpartWidth] = useState(0)
  const counterpartMeaningWidth =
    counterpartWidth > 0
      ? counterpartWidth / (typography.caption.fontSize * Math.min(fontScale, MAX_SCALE.caption))
      : true

  return (
    <Animated.View style={shakeStyle}>
      <PressableScale
        accessibilityLabel={`${index + 1}、${text}${
          state === 'correct' ? '、正解' : state === 'wrong' ? '、不正解' : ''
        }${isRevealed ? `、${counterpart}` : ''}`}
        accessibilityState={{ disabled: isRevealed }}
        disabled={isRevealed}
        pressedScale={0.98}
        onPress={onPress}
        style={[styles.choice, state === 'wrong' && styles.wrong]}
      >
        {state === 'correct' && <Animated.View style={[styles.correct, inkStyle]} />}
        <View style={styles.mark}>
          {state === 'correct' ? (
            <Animated.View style={inkStyle}>
              <Icon name="check" size={18} color={colors.success} />
            </Animated.View>
          ) : state === 'wrong' ? (
            <Icon name="x" size={18} color={colors.danger} />
          ) : (
            <View style={styles.ring} />
          )}
        </View>
        <View style={styles.body} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
          {/* 一筆は文字の長さに合わせる */}
          <View style={styles.text}>
            <Text
              font={isWord ? 'word' : 'ui'}
              tone={state === 'rest' ? 'muted' : 'ink'}
              style={isWord ? styles.word : meaningStyle}
              numberOfLines={isWord ? 2 : 3}
              maxFontSizeMultiplier={MAX_TEXT_SCALE}
              phrases={isWord ? false : meaningWidth}
            >
              {text}
            </Text>
            {state === 'correct' && (
              <InkReveal progress={ink} style={styles.line}>
                <Underline color={colors.success} />
              </InkReveal>
            )}
          </View>
        </View>
        {/* 答える前から場所を取り、答えても行の高さと折り返しを変えない */}
        <View
          onLayout={(event) => setCounterpartWidth(event.nativeEvent.layout.width)}
          style={[isWord ? styles.counterpartMeaning : styles.counterpartWord, !isRevealed && styles.hidden]}
          aria-hidden={!isRevealed}
          accessibilityElementsHidden={!isRevealed}
          importantForAccessibility={isRevealed ? 'auto' : 'no-hide-descendants'}
        >
          <Text
            variant="caption"
            tone="muted"
            align="right"
            numberOfLines={isWord ? 2 : 1}
            phrases={isWord && counterpartMeaningWidth}
          >
            {counterpart}
          </Text>
        </View>
      </PressableScale>
    </Animated.View>
  )
}

const MAX_TEXT_SCALE = 1.6
// これより長い意味は、字を詰めて3行まで見せる
const LONG_CHOICE_LENGTH = 40

const styles = StyleSheet.create({
  choice: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    paddingHorizontal: space(3.5),
    paddingVertical: space(2.5),
    borderRadius: radius.control + 2,
    backgroundColor: colors.paperRaised,
    borderWidth: 1,
    borderColor: colors.line,
  },
  wrong: { backgroundColor: colors.dangerSoft, borderColor: 'rgba(174, 58, 45, 0.35)' },
  correct: {
    ...StyleSheet.absoluteFillObject,
    margin: -1,
    borderRadius: radius.control + 2,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: 'rgba(44, 106, 73, 0.4)',
  },
  mark: { width: 20, alignItems: 'center' },
  ring: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: colors.lineStrong },
  body: { flex: 1 },
  text: { alignSelf: 'flex-start', maxWidth: '100%' },
  word: { fontSize: 19, lineHeight: 28 },
  meaning: { fontSize: 15, lineHeight: 23 },
  meaningLong: { fontSize: 13, lineHeight: 20 },
  // 一筆は行の下に重ねる（引いても下の選択肢を押し下げない）
  line: { position: 'absolute', left: -space(2), right: -space(2), bottom: -space(1.5), height: 10 },
  counterpartWord: { maxWidth: '36%' },
  counterpartMeaning: { width: '48%' },
  hidden: { opacity: 0 },
})
