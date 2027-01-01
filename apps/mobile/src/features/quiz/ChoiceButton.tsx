import { useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated'
import { colors, radius, space } from '~/theme'
import { Icon } from '~/ui/Icon'
import { InkReveal, Underline } from '~/ui/Ink'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'

/**
 * asking: まだ答えていない / correct: 正解の選択肢 / wrong: 選んで外れた / rest: そのほか
 */
export type ChoiceState = 'asking' | 'correct' | 'wrong' | 'rest'

export function ChoiceButton({
  text,
  isWord,
  index,
  state,
  ink,
  shake,
  onPress,
}: {
  text: string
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
  const [width, setWidth] = useState(0)
  const { fontScale } = useWindowDimensions()
  const textWidth = width - space(9) * 2
  const meaningWidth =
    textWidth > 0 ? textWidth / (styles.meaning.fontSize * Math.min(fontScale, MAX_TEXT_SCALE)) : true

  return (
    <Animated.View style={shakeStyle} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <PressableScale
        accessibilityLabel={`${index + 1}、${text}${
          state === 'correct' ? '、正解' : state === 'wrong' ? '、不正解' : ''
        }`}
        accessibilityState={{ disabled: state !== 'asking' }}
        disabled={state !== 'asking'}
        pressedScale={0.98}
        onPress={onPress}
        style={[styles.choice, state === 'wrong' && styles.wrong, state === 'rest' && styles.rest]}
      >
        {state === 'correct' && <Animated.View style={[styles.correct, inkStyle]} />}
        <View style={styles.body}>
          <Text
            font={isWord ? 'word' : 'ui'}
            align="center"
            tone={state === 'wrong' ? 'danger' : 'ink'}
            style={isWord ? styles.word : styles.meaning}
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
        {state === 'correct' && (
          <Animated.View style={[styles.mark, inkStyle]}>
            <Icon name="check" size={18} color={colors.success} />
          </Animated.View>
        )}
        {state === 'wrong' && (
          <View style={styles.mark}>
            <Icon name="x" size={18} color={colors.danger} />
          </View>
        )}
      </PressableScale>
    </Animated.View>
  )
}

const MAX_TEXT_SCALE = 1.6

const styles = StyleSheet.create({
  choice: {
    minHeight: 60,
    justifyContent: 'center',
    paddingHorizontal: space(9),
    paddingVertical: space(3),
    borderRadius: radius.control + 2,
    backgroundColor: colors.paperRaised,
    borderWidth: 1,
    borderColor: colors.line,
  },
  wrong: { backgroundColor: colors.dangerSoft, borderColor: 'rgba(174, 58, 45, 0.35)' },
  rest: { opacity: 0.45 },
  correct: {
    ...StyleSheet.absoluteFillObject,
    margin: -1,
    borderRadius: radius.control + 2,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: 'rgba(44, 106, 73, 0.4)',
  },
  body: { alignSelf: 'center', maxWidth: '100%' },
  word: { fontSize: 20, lineHeight: 30 },
  meaning: { fontSize: 15, lineHeight: 23 },
  line: { marginTop: 1, marginHorizontal: -space(2), height: 10 },
  mark: { position: 'absolute', right: space(3), top: 0, bottom: 0, justifyContent: 'center' },
})
