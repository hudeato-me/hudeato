import type { QuizDirection, QuizQuestion, QuizSessionItem, QuizTimeLimit } from '@hudeato/schema'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { playAnswerSound } from '~/features/speech/sounds'
import { speak, stopSpeaking } from '~/features/speech/speech'
import { haptics } from '~/lib/haptics'
import { DURATION, EASE_BRUSH, EASE_OUT } from '~/lib/motion'
import { usePreferences } from '~/lib/preferences'
import { colors, radius, SCREEN_PADDING, space, TOUCH_TARGET } from '~/theme'
import { PhraseText } from '~/ui/PhraseText'
import { Text } from '~/ui/Text'
import { ChoiceButton, type ChoiceState } from './ChoiceButton'

// 答え合わせを見せる時間。外したときは正解を読む時間を足す
const FEEDBACK_MS = { correct: 750, wrong: 1500, skipped: 450 } as const
// 続けて押してしまった指で、次へ飛ばさない
const ADVANCE_GUARD_MS = 220
const SHAKE_STEP_MS = 60
// 残りがこの割合を切ったら、時間の線を朱にする
const TIMER_DANGER = 0.3

type Answer = { selected: number | null; skipped: boolean }

export function QuestionSheet({
  question,
  direction,
  timeLimit,
  isActive,
  isPaused,
  onAnswer,
}: {
  question: QuizQuestion
  direction: QuizDirection
  timeLimit: QuizTimeLimit
  /** 次の問題へ送られて去るところは false */
  isActive: boolean
  /** 確認を出している間は時間を止める */
  isPaused: boolean
  onAnswer: (item: QuizSessionItem) => void
}) {
  const { preferences } = usePreferences()
  const reduceMotion = useReducedMotion()
  const [answer, setAnswer] = useState<Answer | null>(null)
  const answerRef = useRef<Answer | null>(null)
  const answeredAt = useRef(0)
  const isAdvanced = useRef(false)
  const feedbackTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const scroll = useRef<ScrollView>(null)
  // 正解が画面の外に残らないように、選択肢の位置を覚えておく
  const layout = useRef({ viewport: 0, choices: 0, bottoms: [] as number[] })
  const remainingMs = useRef(timeLimit * 1000)
  const timer = useSharedValue(1)
  const ink = useSharedValue(0)
  const shake = useSharedValue(0)

  const advance = useCallback(() => {
    const current = answerRef.current
    if (!current || isAdvanced.current) return
    isAdvanced.current = true
    clearTimeout(feedbackTimer.current)
    onAnswer({
      wordId: question.wordId,
      meaningId: question.meaningId,
      prompt: question.prompt,
      selectedText: current.selected === null ? null : question.choices[current.selected]!,
      correctText: question.choices[question.correctIndex]!,
      correct: current.selected === question.correctIndex,
      skipped: current.skipped,
    })
  }, [onAnswer, question])

  const settle = useCallback(
    (selected: number | null, skipped = false) => {
      if (answerRef.current) return
      const next = { selected, skipped }
      answerRef.current = next
      answeredAt.current = Date.now()
      setAnswer(next)
      cancelAnimation(timer)
      const correct = selected === question.correctIndex
      const { viewport, choices, bottoms } = layout.current
      const hidden = choices + (bottoms[question.correctIndex] ?? 0) + space(3) - viewport
      if (!correct && !skipped && hidden > 0) {
        scroll.current?.scrollTo({ y: hidden, animated: !reduceMotion })
      }
      if (correct) haptics.success()
      else haptics.error()
      playAnswerSound(correct)
      const answerText = question.choices[question.correctIndex]!
      AccessibilityInfo.announceForAccessibility(
        correct ? '正解' : skipped ? 'わからない' : `不正解。正解は ${answerText}`,
      )
      const brush = withTiming(1, { duration: DURATION.stroke, easing: EASE_BRUSH })
      if (!skipped) {
        if (!correct && selected !== null && !reduceMotion) {
          // 首を1回だけ振ってから、正解に墨を入れる
          shake.value = withSequence(
            withTiming(-6, { duration: SHAKE_STEP_MS }),
            withTiming(4, { duration: SHAKE_STEP_MS * 2, easing: Easing.linear }),
            withTiming(0, { duration: SHAKE_STEP_MS, easing: EASE_OUT }),
          )
        }
        ink.value = correct ? brush : withDelay(150, brush)
      }
      feedbackTimer.current = setTimeout(
        advance,
        FEEDBACK_MS[correct ? 'correct' : skipped ? 'skipped' : 'wrong'],
      )
    },
    [advance, ink, question, reduceMotion, shake, timer],
  )

  // 時間は、画面を見ている間だけ進める
  useEffect(() => {
    if (!isActive || isPaused || answer) return
    let timeout: ReturnType<typeof setTimeout> | undefined
    let startedAt = 0
    const resume = () => {
      if (timeout) return
      startedAt = Date.now()
      timeout = setTimeout(() => settle(null), remainingMs.current)
      // 残り時間は情報なので、動きを減らす設定でも進める
      timer.value = withTiming(0, {
        duration: remainingMs.current,
        easing: Easing.linear,
        reduceMotion: ReduceMotion.Never,
      })
    }
    const pause = () => {
      if (!timeout) return
      clearTimeout(timeout)
      timeout = undefined
      cancelAnimation(timer)
      remainingMs.current = Math.max(0, remainingMs.current - (Date.now() - startedAt))
    }
    if (AppState.currentState !== 'background') resume()
    const subscription = AppState.addEventListener('change', (state) =>
      state === 'active' ? resume() : pause(),
    )
    return () => {
      pause()
      subscription.remove()
    }
  }, [isActive, isPaused, answer, settle, timer])

  const isWordPrompt = direction === 'wordToMeaning'

  useEffect(() => {
    if (!isActive || !preferences.sound) return
    void speak(question.prompt)
    return () => stopSpeaking()
  }, [isActive, preferences.sound, question.prompt])

  useEffect(() => () => clearTimeout(feedbackTimer.current), [])

  // ハードウェアキーボード（web）: 1〜4 で答え、Enter で次へ
  useEffect(() => {
    if (Platform.OS !== 'web' || !isActive || isPaused) return
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      const index = ['1', '2', '3', '4'].indexOf(event.key)
      if (index >= 0) settle(index)
      else if (event.key === '0') settle(null, true)
      else if (event.key === 'Enter' && answerRef.current) {
        event.preventDefault()
        advance()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isActive, isPaused, settle, advance])

  const timerStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: timer.value }] }))
  const dangerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(timer.value, [TIMER_DANGER - 0.06, TIMER_DANGER], [1, 0], 'clamp'),
  }))

  const stateOf = (index: number): ChoiceState => {
    if (!answer) return 'asking'
    // 「わからない」は答え合わせをしない
    if (answer.skipped) return 'rest'
    if (index === question.correctIndex) return 'correct'
    return index === answer.selected ? 'wrong' : 'rest'
  }

  const promptLength = [...question.prompt].length
  const isTimeUp = answer !== null && answer.selected === null && !answer.skipped

  return (
    <ScrollView
      ref={scroll}
      onLayout={(event) => {
        layout.current.viewport = event.nativeEvent.layout.height
      }}
      style={styles.sheet}
      contentContainerStyle={styles.content}
      bounces={false}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.paper}>
        <View style={styles.prompt}>
          {isWordPrompt ? (
            <Text
              font="word"
              align="center"
              accessibilityRole="header"
              numberOfLines={8}
              style={promptLength > 14 ? styles.wordLong : styles.word}
              maxFontSizeMultiplier={1.4}
            >
              {question.prompt}
            </Text>
          ) : (
            <PhraseText
              align="center"
              accessibilityRole="header"
              numberOfLines={8}
              style={promptLength > 40 ? styles.meaningLong : styles.meaning}
              maxFontSizeMultiplier={1.4}
            >
              {question.prompt}
            </PhraseText>
          )}
        </View>
        <View style={styles.timer} aria-hidden accessibilityElementsHidden>
          <Animated.View style={[styles.timerFill, timerStyle]}>
            <Animated.View style={[styles.timerDanger, dangerStyle]} />
          </Animated.View>
        </View>
      </View>

      <View
        style={styles.choices}
        onLayout={(event) => {
          layout.current.choices = event.nativeEvent.layout.y
        }}
      >
        {question.choices.map((choice, index) => (
          <View
            key={index}
            onLayout={(event) => {
              const { y, height } = event.nativeEvent.layout
              layout.current.bottoms[index] = y + height
            }}
          >
            <ChoiceButton
              index={index}
              text={choice}
              isWord={!isWordPrompt}
              state={stateOf(index)}
              ink={ink}
              shake={shake}
              onPress={() => settle(index)}
            />
          </View>
        ))}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !!answer }}
        disabled={!!answer}
        onPress={() => settle(null, true)}
        style={({ pressed }) => [styles.skip, (pressed || answer?.skipped) && styles.skipPressed]}
      >
        <Text variant="label" tone={isTimeUp ? 'danger' : answer && !answer.skipped ? 'faint' : 'muted'}>
          {isTimeUp ? '時間切れ' : 'わからない'}
        </Text>
      </Pressable>

      {answer && (
        // 答え合わせの間は、どこを押しても次へ進める
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="次へ進む"
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (Date.now() - answeredAt.current > ADVANCE_GUARD_MS) advance()
          }}
        />
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.paper },
  content: {
    flexGrow: 1,
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: space(1),
    paddingBottom: space(2),
    gap: space(4),
  },
  paper: {
    flexGrow: 1,
    minHeight: 168,
    borderRadius: radius.card,
    backgroundColor: colors.paperRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    boxShadow: '0px 2px 14px rgba(29, 28, 26, 0.05)',
    overflow: 'hidden',
  },
  prompt: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space(6) },
  word: { fontSize: 38, lineHeight: 54 },
  wordLong: { fontSize: 26, lineHeight: 40 },
  meaning: { fontSize: 20, lineHeight: 32 },
  meaningLong: { fontSize: 17, lineHeight: 28 },
  timer: { height: 3, marginHorizontal: space(5), marginBottom: space(4) },
  timerFill: {
    flex: 1,
    backgroundColor: colors.lineStrong,
    transformOrigin: 'left center',
    borderRadius: radius.pill,
  },
  timerDanger: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.danger,
    borderRadius: radius.pill,
  },
  choices: { gap: space(2.5) },
  skip: {
    minHeight: TOUCH_TARGET,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.control,
  },
  skipPressed: { backgroundColor: colors.wash },
})
