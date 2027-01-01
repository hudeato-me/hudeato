import type { QuizDirection, QuizQuestion, QuizSessionItem, QuizTimeLimit } from '@hudeato/schema'
import { useCallback, useEffect, useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'
import { DURATION, EASE_IN, EASE_OUT } from '~/lib/motion'
import { usePreferences } from '~/lib/preferences'
import { colors, CONTENT_MAX_WIDTH, SCREEN_PADDING, space } from '~/theme'
import { IconButton } from '~/ui/IconButton'
import { InkProgress } from '~/ui/Ink'
import { Text } from '~/ui/Text'
import { QuestionSheet } from './QuestionSheet'

/** 出題中の画面。問題は1枚の紙で、答えるたびに左へ送って下の紙を出す。 */
export function QuizPlaying({
  setId,
  questions,
  index,
  direction,
  timeLimit,
  isPaused,
  onAnswer,
  onQuit,
}: {
  setId: string
  questions: QuizQuestion[]
  index: number
  direction: QuizDirection
  timeLimit: QuizTimeLimit
  isPaused: boolean
  onAnswer: (item: QuizSessionItem) => void
  onQuit: () => void
}) {
  const { preferences, toggleSound } = usePreferences()
  // 画面にある紙。送った直後だけ2枚になる
  const [sheets, setSheets] = useState([index])
  if (sheets[sheets.length - 1] !== index) setSheets([sheets[sheets.length - 1]!, index])

  const progress = useSharedValue((index + 1) / questions.length)
  useEffect(() => {
    progress.value = withTiming((index + 1) / questions.length, {
      duration: DURATION.stroke,
      easing: EASE_OUT,
    })
  }, [index, progress, questions.length])

  const remove = useCallback((sheet: number) => {
    setSheets((current) => current.filter((other) => other !== sheet))
  }, [])

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.column}>
        <View style={styles.header}>
          <IconButton label="クイズをやめる" icon="x" onPress={onQuit} />
          <Text variant="label" tone="muted" style={styles.count}>
            {index + 1} / {questions.length}
          </Text>
          <IconButton
            label={preferences.sound ? '音を消す' : '音を出す'}
            icon={preferences.sound ? 'volume-2' : 'volume-x'}
            color={preferences.sound ? colors.ink : colors.inkMuted}
            onPress={toggleSound}
          />
        </View>
        <View style={styles.progress}>
          <InkProgress
            progress={progress}
            label="クイズの進み具合"
            now={index + 1}
            max={questions.length}
          />
        </View>
        <View style={styles.stack}>
          {sheets.map((sheet) => (
            <Paper
              key={sheet}
              isLeaving={sheet !== index}
              isFirst={sheet === 0}
              onGone={() => remove(sheet)}
            >
              <QuestionSheet
                setId={setId}
                question={questions[sheet]!}
                isLast={sheet === questions.length - 1}
                direction={direction}
                timeLimit={timeLimit}
                isActive={sheet === index}
                isPaused={isPaused}
                onAnswer={onAnswer}
              />
            </Paper>
          ))}
        </View>
      </View>
    </SafeAreaView>
  )
}

/** 紙を送る動き。去る紙は左へすべり、下の紙は持ち上がって正面に来る。 */
function Paper({
  isLeaving,
  isFirst,
  onGone,
  children,
}: {
  isLeaving: boolean
  isFirst: boolean
  onGone: () => void
  children: React.ReactNode
}) {
  const { width } = useWindowDimensions()
  const reduceMotion = useReducedMotion()
  const away = useSharedValue(0)
  const under = useSharedValue(isFirst ? 0 : 1)

  useEffect(() => {
    if (!isFirst) under.value = withTiming(0, { duration: DURATION.enter + 60, easing: EASE_OUT })
  }, [isFirst, under])

  useEffect(() => {
    if (!isLeaving) return
    away.value = withTiming(
      1,
      { duration: reduceMotion ? DURATION.exit : 240, easing: EASE_IN },
      (finished) => {
        if (finished) scheduleOnRN(onGone)
      },
    )
    // onGone は毎回作り直されるので、去り始めた一度だけ動かす
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLeaving])

  const style = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: 1 - away.value, transform: [] }
      : {
          opacity: 1,
          transform: [
            { translateX: -away.value * width * 1.1 },
            { translateY: under.value * 12 },
            { rotate: `${-away.value * 4}deg` },
            { scale: 1 - under.value * 0.05 },
          ],
        },
  )

  return (
    <Animated.View
      // 去る紙は操作を受けない
      pointerEvents={isLeaving ? 'none' : 'auto'}
      aria-hidden={isLeaving}
      accessibilityElementsHidden={isLeaving}
      importantForAccessibility={isLeaving ? 'no-hide-descendants' : 'auto'}
      style={[StyleSheet.absoluteFill, { zIndex: isLeaving ? 2 : 1 }, isLeaving && styles.leaving, style]}
    >
      {children}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  column: { flex: 1, width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space(2.5),
    minHeight: 52,
  },
  count: { fontVariant: ['tabular-nums'] },
  progress: { paddingHorizontal: SCREEN_PADDING, paddingBottom: space(2) },
  stack: { flex: 1, overflow: 'hidden' },
  leaving: { boxShadow: '6px 0px 24px rgba(29, 28, 26, 0.12)' },
})
