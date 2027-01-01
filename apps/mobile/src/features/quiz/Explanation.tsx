// 答えた後に、問題の紙の下側で見せる解説。外した問題は例文や語源まで出す
import { WORD_FIELDS, type QuizQuestion } from '@hudeato/schema'
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { useWordPeek } from '~/features/words/peek-queries'
import { DURATION, EASE_OUT } from '~/lib/motion'
import { colors, space } from '~/theme'
import { PhraseText } from '~/ui/PhraseText'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { Text } from '~/ui/Text'

export type Verdict = 'correct' | 'chosen' | 'skipped' | 'timeout'

const VERDICT_LABEL: Record<Verdict, string> = {
  correct: '正解',
  chosen: '正しくはこちら',
  skipped: '答えはこちら',
  timeout: '時間になりました',
}

const DETAIL_FIELDS = ['example', 'collocation', 'synonym', 'etymology'] as const

export function Explanation({
  setId,
  question,
  verdict,
  isWordAnswer,
}: {
  setId: string
  question: QuizQuestion
  verdict: Verdict
  /** 答えが集めた言葉そのものか */
  isWordAnswer: boolean
}) {
  const isCorrect = verdict === 'correct'
  // 正解なら解説は取りに行かず、答えそのものをもう一度目に入れる
  const word = useWordPeek(setId, isCorrect ? null : question.wordId)
  const meaning = word.data?.meanings.find((item) => item.id === question.meaningId)
  const answer = question.choices[question.correctIndex]!

  // 問題文が上へ抜けてから現れる
  const appear = useSharedValue(0)
  useEffect(() => {
    appear.value = withDelay(DURATION.exit, withTiming(1, { duration: DURATION.enter, easing: EASE_OUT }))
  }, [appear])
  const appearStyle = useAnimatedStyle(() => ({ opacity: appear.value }))

  return (
    <Animated.View style={[styles.explanation, appearStyle]}>
      <View style={styles.verdict}>
        <Text variant="label" tone={isCorrect ? 'success' : 'ink'}>
          {VERDICT_LABEL[verdict]}
        </Text>
        {meaning && (
          <Text variant="caption" tone="muted" numberOfLines={1} style={styles.reading}>
            {[meaning.partOfSpeech, meaning.phonetic].filter(Boolean).join('　')}
          </Text>
        )}
      </View>
      {isWordAnswer ? (
        <Text font="word" align="center" style={styles.word}>
          {answer}
        </Text>
      ) : (
        <PhraseText align="center" style={styles.meaning}>
          {answer}
        </PhraseText>
      )}
      {!isCorrect &&
        (word.isPending ? (
          <SkeletonRegion style={styles.details}>
            <Skeleton height={14} width="90%" />
            <Skeleton height={14} width="64%" />
          </SkeletonRegion>
        ) : word.isError ? (
          <Text variant="caption" tone="muted">
            くわしい説明を読み込めませんでした。
          </Text>
        ) : (
          <View style={styles.details}>
            {DETAIL_FIELDS.map((field) => {
              const value = meaning?.[field]?.trim()
              return value ? (
                <View key={field} style={styles.detail}>
                  <Text variant="caption" tone="muted" style={styles.label}>
                    {WORD_FIELDS[field].label}
                  </Text>
                  <Text variant="caption" tone="soft" phrases style={styles.value}>
                    {value}
                  </Text>
                </View>
              ) : null
            })}
          </View>
        ))}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  explanation: {
    marginHorizontal: space(5),
    paddingTop: space(3),
    paddingBottom: space(3),
    gap: space(2),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.lineStrong,
  },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  reading: { flexShrink: 1 },
  word: { fontSize: 22, lineHeight: 34 },
  meaning: { fontSize: 16, lineHeight: 26 },
  details: { gap: space(1.5) },
  detail: { flexDirection: 'row', gap: space(3) },
  label: { width: 96 },
  value: { flex: 1 },
})
