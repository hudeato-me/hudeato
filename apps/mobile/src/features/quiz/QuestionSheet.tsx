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
import { Button } from '~/ui/Button'
import { PhraseText } from '~/ui/PhraseText'
import { Text } from '~/ui/Text'
import { ChoiceButton, type ChoiceState } from './ChoiceButton'
import { Explanation, type Verdict } from './Explanation'

// 正解を見せてから次へ進むまで。外したときは読み終えるまで待つ
const NEXT_AFTER_CORRECT_MS = 1100
// 答えた直後の押し間違いで、正解の一筆を見逃さないための間
const ADVANCE_GUARD_MS = 300
const SHAKE_STEP_MS = 60
// 答えた後の問題文の、紙の上からの余白（4pt の格子）
const ANSWERED_PROMPT_TOP = 4
// 残りがこの割合を切ったら、時間の線を朱にする
const TIMER_DANGER = 0.3

type Answer = { selected: number | null; skipped: boolean }

export function QuestionSheet({
  setId,
  question,
  direction,
  timeLimit,
  isLast,
  isActive,
  isPaused,
  onAnswer,
}: {
  setId: string
  question: QuizQuestion
  direction: QuizDirection
  timeLimit: QuizTimeLimit
  isLast: boolean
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
  // 答えた瞬間の紙の高さ。解説が出ても選択肢の位置を動かさない
  const [paperHeight, setPaperHeight] = useState<number | null>(null)
  const measured = useRef({ paper: 0, promptArea: 0, prompt: 0 })
  const promptSlide = useSharedValue(0)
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
      setPaperHeight(measured.current.paper || null)
      // 問題文は、中央にあった位置から上へ滑らせる
      if (!reduceMotion) {
        const { promptArea, prompt } = measured.current
        promptSlide.value = Math.max(0, (promptArea - prompt) / 2 - space(ANSWERED_PROMPT_TOP))
        promptSlide.value = withTiming(0, { duration: DURATION.enter, easing: EASE_OUT })
      }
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
      if (!correct && selected !== null && !reduceMotion) {
        // 首を1回だけ振ってから、正解に墨を入れる
        shake.value = withSequence(
          withTiming(-6, { duration: SHAKE_STEP_MS }),
          withTiming(4, { duration: SHAKE_STEP_MS * 2, easing: Easing.linear }),
          withTiming(0, { duration: SHAKE_STEP_MS, easing: EASE_OUT }),
        )
      }
      ink.value = correct ? brush : withDelay(150, brush)
      if (correct) feedbackTimer.current = setTimeout(advance, NEXT_AFTER_CORRECT_MS)
    },
    [advance, ink, promptSlide, question, reduceMotion, shake, timer],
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

  const promptStyle = useAnimatedStyle(() => ({ transform: [{ translateY: promptSlide.value }] }))

  const stateOf = (index: number): ChoiceState => {
    if (!answer) return 'asking'
    if (index === question.correctIndex) return 'correct'
    return index === answer.selected ? 'wrong' : 'rest'
  }

  const promptLength = [...question.prompt].length
  const isCorrect = answer?.selected === question.correctIndex
  const verdict: Verdict | null = !answer
    ? null
    : isCorrect
      ? 'correct'
      : answer.skipped
        ? 'skipped'
        : answer.selected === null
          ? 'timeout'
          : 'chosen'

  return (
    <View style={styles.sheet}>
      <View style={styles.body}>
        <ScrollView
          ref={scroll}
          onLayout={(event) => {
            layout.current.viewport = event.nativeEvent.layout.height
          }}
          contentContainerStyle={styles.content}
          bounces={false}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={[styles.paper, paperHeight !== null && { height: paperHeight, flexGrow: 0 }]}
            onLayout={(event) => {
              measured.current.paper = event.nativeEvent.layout.height
            }}
          >
            <ScrollView
              style={styles.fill}
              contentContainerStyle={styles.paperContent}
              nestedScrollEnabled
              bounces={false}
            >
              <View
                style={answer ? styles.promptAnswered : styles.prompt}
                onLayout={(event) => {
                  if (!answerRef.current) measured.current.promptArea = event.nativeEvent.layout.height
                }}
              >
                <Animated.View
                  style={[styles.promptText, promptStyle]}
                  onLayout={(event) => {
                    measured.current.prompt = event.nativeEvent.layout.height
                  }}
                >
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
                </Animated.View>
              </View>
              {verdict && (
                <Explanation
                  setId={setId}
                  question={question}
                  verdict={verdict}
                  isWordAnswer={!isWordPrompt}
                />
              )}
            </ScrollView>
            <View style={[styles.timer, answer && styles.timerStopped]} aria-hidden accessibilityElementsHidden>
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
                  counterpart={question.choiceOrigins[index]?.counterpart ?? ''}
                  isWord={!isWordPrompt}
                  state={stateOf(index)}
                  ink={ink}
                  shake={shake}
                  onPress={() => settle(index)}
                />
              </View>
            ))}
          </View>
        </ScrollView>

        {isCorrect && (
          // 正解のときは読むものが少ないので、紙のどこを押しても次へ進める
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="次へ進む"
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (Date.now() - answeredAt.current > ADVANCE_GUARD_MS) advance()
            }}
          />
        )}
      </View>

      <View style={styles.footer}>
        {answer ? (
          <Button label={isLast ? '結果を見る' : '次の問題へ'} size="lg" block silent onPress={advance} />
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => settle(null, true)}
            style={({ pressed }) => [styles.skip, pressed && styles.skipPressed]}
          >
            <Text variant="label" tone="muted">
              わからない
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.paper },
  body: { flex: 1 },
  fill: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: space(1),
    paddingBottom: space(2),
    gap: space(3),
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
  paperContent: { flexGrow: 1 },
  prompt: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space(6) },
  promptAnswered: { alignItems: 'center', paddingHorizontal: space(6), paddingTop: space(ANSWERED_PROMPT_TOP), paddingBottom: space(3) },
  promptText: { alignSelf: 'stretch', alignItems: 'center' },
  word: { fontSize: 38, lineHeight: 54 },
  wordLong: { fontSize: 26, lineHeight: 40 },
  meaning: { fontSize: 20, lineHeight: 32 },
  meaningLong: { fontSize: 17, lineHeight: 28 },
  timer: { height: 3, marginHorizontal: space(5), marginVertical: space(3) },
  timerStopped: { opacity: 0.4 },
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
  choices: { gap: space(2) },
  footer: { minHeight: 60, justifyContent: 'center', paddingHorizontal: SCREEN_PADDING, paddingBottom: space(2) },
  skip: {
    minHeight: TOUCH_TARGET,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.control,
  },
  skipPressed: { backgroundColor: colors.wash },
})
