import type { QuizScope } from '@hudeato/schema'
import { router } from 'expo-router'
import { ScrollView, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { QUIZ_COUNTS, usePreferences, type QuizCount } from '~/lib/preferences'
import { colors, CONTENT_MAX_WIDTH, radius, SCREEN_PADDING, space } from '~/theme'
import { Button } from '~/ui/Button'
import { ScreenHeader } from '~/ui/Screen'
import { SegmentedControl } from '~/ui/SegmentedControl'
import { SwitchRow } from '~/ui/SwitchRow'
import { Text } from '~/ui/Text'
import { QuizHistory } from './QuizHistory'

const SCOPES = [
  { value: 'all', label: 'すべて' },
  { value: 'unanswered', label: '未習得' },
] as const
const DIRECTIONS = [
  { value: 'wordToMeaning', label: '言葉 → 意味' },
  { value: 'meaningToWord', label: '意味 → 言葉' },
] as const
const COUNTS = QUIZ_COUNTS.map((count) => ({ value: String(count), label: `${count}問` }))
const TIME_LIMITS = [
  { value: '10', label: '10秒' },
  { value: '20', label: '20秒' },
  { value: '30', label: '30秒' },
] as const

/** 直前の生成が0件だった範囲、または失敗 */
export type StartProblem = { kind: 'empty'; scope: QuizScope } | { kind: 'error' } | null

export function QuizConfig({
  setId,
  setName,
  isStarting,
  problem,
  onDismissProblem,
  onStart,
  onSelectHistory,
}: {
  setId: string
  setName: string
  isStarting: boolean
  problem: StartProblem
  onDismissProblem: () => void
  onStart: (scope?: QuizScope) => void
  onSelectHistory: (sessionId: string) => void
}) {
  const { preferences, updatePreferences } = usePreferences()
  const { quiz } = preferences
  const change = (patch: Partial<typeof quiz>) => {
    onDismissProblem()
    updatePreferences({ quiz: { ...quiz, ...patch } })
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader title="4択クイズ" leading="back" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="label" tone="muted" style={styles.setName}>
          {setName} から出題します
        </Text>

        <Field label="範囲">
          <SegmentedControl
            label="出題範囲"
            options={SCOPES}
            value={quiz.scope}
            onChange={(scope) => change({ scope })}
          />
        </Field>
        <Field label="向き">
          <SegmentedControl
            label="出題の向き"
            options={DIRECTIONS}
            value={quiz.direction}
            onChange={(direction) => change({ direction })}
          />
        </Field>
        <Field label="問題数">
          <SegmentedControl
            label="問題数"
            options={COUNTS}
            value={String(quiz.count)}
            onChange={(count) => change({ count: Number(count) as QuizCount })}
          />
        </Field>
        <Field label="1問の時間">
          <SegmentedControl
            label="1問の時間"
            options={TIME_LIMITS}
            value={String(quiz.timeLimit) as '10' | '20' | '30'}
            onChange={(limit) => change({ timeLimit: Number(limit) as 10 | 20 | 30 })}
          />
        </Field>
        <View style={styles.card}>
          <SwitchRow
            label="音"
            detail="発音の自動再生と正誤の音"
            value={preferences.sound}
            onChange={(sound) => updatePreferences({ sound })}
          />
        </View>

        <View style={styles.history}>
          <QuizHistory setId={setId} onSelect={onSelectHistory} />
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {problem && (
          <View role="alert" accessibilityLiveRegion="polite" style={styles.problem}>
            <Text variant="label" tone="soft" align="center" style={styles.problemText}>
              {problem.kind === 'error'
                ? 'クイズを作れませんでした。通信環境を確認して、もう一度お試しください'
                : problem.scope === 'unanswered'
                  ? '未習得の言葉はありません。ぜんぶ覚えています'
                  : '出題には、意味の入った言葉が4つ以上必要です'}
            </Text>
            {problem.kind === 'empty' &&
              (problem.scope === 'unanswered' ? (
                <Button
                  label="すべてから出題する"
                  variant="ghost"
                  size="sm"
                  onPress={() => onStart('all')}
                />
              ) : (
                <Button
                  label="言葉を集める"
                  icon="plus"
                  variant="ghost"
                  size="sm"
                  onPress={() => router.push('/capture')}
                />
              ))}
          </View>
        )}
        <Button
          label="始める"
          loadingLabel="問題を作っています"
          size="lg"
          block
          loading={isStarting}
          onPress={() => onStart()}
        />
      </View>
    </SafeAreaView>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text variant="label" tone="muted" aria-hidden accessibilityElementsHidden>
        {label}
      </Text>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: SCREEN_PADDING,
    paddingBottom: space(6),
    gap: space(4),
  },
  setName: { fontWeight: '400' },
  field: { gap: space(1.5) },
  card: {
    backgroundColor: colors.paperRaised,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    paddingHorizontal: space(4),
    marginTop: space(1),
  },
  history: { marginTop: space(4) },
  footer: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: space(3),
    paddingBottom: space(2),
    gap: space(2),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  problem: { alignItems: 'center' },
  problemText: { fontWeight: '400' },
})
