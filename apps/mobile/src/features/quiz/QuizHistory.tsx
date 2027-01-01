import { StyleSheet, View } from 'react-native'
import { formatWhen } from '~/lib/format-when'
import { haptics } from '~/lib/haptics'
import { colors, radius, space } from '~/theme'
import { Button } from '~/ui/Button'
import { Icon } from '~/ui/Icon'
import { PressableScale } from '~/ui/PressableScale'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { Text } from '~/ui/Text'
import { useQuizSessions } from './queries'

const SCOPE = { all: 'すべて', unanswered: '未習得' } as const
const DIRECTION = { wordToMeaning: '言葉 → 意味', meaningToWord: '意味 → 言葉' } as const

/** これまでのクイズ。無ければ何も出さない。 */
export function QuizHistory({
  setId,
  onSelect,
}: {
  setId: string
  onSelect: (sessionId: string) => void
}) {
  const { data, isPending, isError, refetch, isRefetching } = useQuizSessions(setId)

  if (isPending) {
    return (
      <SkeletonRegion style={styles.skeleton}>
        <Skeleton height={64} radius={radius.card} />
        <Skeleton height={64} radius={radius.card} />
      </SkeletonRegion>
    )
  }
  if (isError && !data) {
    return (
      <View style={styles.error}>
        <Text variant="caption" tone="muted">
          これまでの結果を読み込めませんでした
        </Text>
        <Button
          label="もう一度試す"
          variant="ghost"
          size="sm"
          loading={isRefetching}
          onPress={() => void refetch()}
        />
      </View>
    )
  }
  if (!data || data.length === 0) return null

  return (
    <View style={styles.section}>
      <Text variant="label" tone="muted" accessibilityRole="header">
        これまでの結果
      </Text>
      <View style={styles.list}>
        {data.map((session, index) => (
          <PressableScale
            key={session.id}
            pressedScale={0.99}
            accessibilityLabel={`${formatWhen(session.createdAt)}、${session.totalCount}問中${session.correctCount}問正解`}
            onPress={() => {
              haptics.press()
              onSelect(session.id)
            }}
            style={[styles.row, index < data.length - 1 && styles.divider]}
          >
            <Text variant="heading" style={styles.score}>
              {session.correctCount}
              <Text variant="label" tone="muted">
                {' '}
                / {session.totalCount}
              </Text>
            </Text>
            <View style={styles.texts}>
              <Text variant="label" tone="soft">
                {formatWhen(session.createdAt)}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {SCOPE[session.scope]} ・ {DIRECTION[session.direction]} ・ {session.timeLimitSeconds}秒
              </Text>
            </View>
            <Icon name="chevron-right" size={18} color={colors.inkFaint} />
          </PressableScale>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: space(2) },
  skeleton: { gap: space(2) },
  error: { alignItems: 'center', gap: space(1) },
  list: {
    backgroundColor: colors.paperRaised,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    paddingHorizontal: space(4),
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 64 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  score: { width: 66, fontVariant: ['tabular-nums'] },
  texts: { flex: 1 },
})
