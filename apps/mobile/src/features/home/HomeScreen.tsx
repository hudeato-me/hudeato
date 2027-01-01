import { router } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { RefreshControl, StyleSheet, View } from 'react-native'
import { useStudySummary } from '~/features/study/queries'
import { TodayCard } from '~/features/study/TodayCard'
import { WordSetGate } from '~/features/word-sets/WordSetGate'
import { useWordSets } from '~/features/word-sets/WordSetProvider'
import { WordSetSwitcher } from '~/features/word-sets/WordSetSwitcher'
import { OfflineNotice } from '~/features/words/OfflineNotice'
import { UnsentNotice } from '~/features/words/UnsentNotice'
import { useDashboard, useWordTexts, type Dashboard } from '~/features/words/queries'
import { WordRow } from '~/features/words/WordRow'
import { useHiddenWords } from '~/features/words/WordsProvider'
import { colors, radius, shadow, space } from '~/theme'
import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import { ErrorState } from '~/ui/ErrorState'
import { Screen } from '~/ui/Screen'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { Text } from '~/ui/Text'
import { Cascade } from './Cascade'
import { Footprints } from './Footprints'
import { countStreak, dayKey } from './streak'

const RECENT_LIMIT = 5

export function HomeScreen() {
  const { selectedSet } = useWordSets()
  const setId = selectedSet?.id
  const dashboard = useDashboard(setId)
  const texts = useWordTexts(setId)
  const summary = useStudySummary(setId)
  const [isRefreshing, setRefreshing] = useState(false)

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([dashboard.refetch(), texts.refetch(), summary.refetch()])
    setRefreshing(false)
  }

  return (
    <Screen
      title="ホーム"
      actions={<WordSetSwitcher />}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={() => void refresh()}
          tintColor={colors.inkMuted}
        />
      }
    >
      <WordSetGate>
        <OfflineNotice />
        <UnsentNotice />
        <HomeContent dashboard={dashboard} texts={texts} summary={summary} />
      </WordSetGate>
    </Screen>
  )
}

const openCapture = () => router.push('/capture')

function HomeContent({
  dashboard,
  texts,
  summary,
}: {
  dashboard: ReturnType<typeof useDashboard>
  texts: ReturnType<typeof useWordTexts>
  summary: ReturnType<typeof useStudySummary>
}) {
  const { selectedSet } = useWordSets()
  const setId = selectedSet!.id
  const hidden = useHiddenWords()
  const words = useMemo(
    () => texts.data?.filter((word) => !hidden.has(word.id)),
    [texts.data, hidden],
  )

  const open = useCallback(
    (wordId: string) => router.push({ pathname: '/word/[id]', params: { id: wordId, setId } }),
    [setId],
  )

  if (dashboard.isPending || texts.isPending || summary.isPending) return <HomeSkeleton />
  if (!dashboard.data || !words) {
    return (
      <ErrorState
        title="ホームを読み込めませんでした"
        onRetry={() => {
          void dashboard.refetch()
          void texts.refetch()
        }}
        isRetrying={dashboard.isFetching || texts.isFetching}
      />
    )
  }

  const data = dashboard.data
  if (words.length === 0) {
    return (
      <>
        <EmptyState
          icon="feather"
          title={data.totalWords > 0 ? 'このセットに言葉を集めましょう' : '最初の言葉を集めましょう'}
          description="気になった言葉を書くだけで、意味と例文は AI が補います。"
          action={<Button label="言葉を集める" icon="plus" onPress={openCapture} />}
          style={styles.paper}
        />
        {data.activityTimestamps.length > 0 && <Record data={data} />}
      </>
    )
  }

  const recent = data.recentWords.filter((word) => !hidden.has(word.id)).slice(0, RECENT_LIMIT)
  const mastered = new Set(words.filter((word) => word.isMastered).map((word) => word.id))

  return (
    <>
      {summary.data && (
        <TodayCard
          setName={selectedSet!.name}
          summary={summary.data}
          footer={<Streak data={data} dueElsewhere={data.dueWords - summary.data.dueWords} />}
        />
      )}

      <View style={[styles.paper, styles.cascadeCard]}>
        <Cascade key={setId} setId={setId} words={words} onOpen={open} />
        <Button
          label="眺める"
          variant="ghost"
          size="sm"
          icon="book-open"
          onPress={() => router.push('/browse')}
          style={styles.browse}
        />
      </View>

      <Record data={data} />

      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <Text variant="label" tone="muted" accessibilityRole="header">
            最近集めた言葉
          </Text>
          <Button
            label="すべて見る"
            variant="ghost"
            size="sm"
            onPress={() => router.navigate('/list')}
          />
        </View>
        <View style={[styles.paper, styles.recent]}>
          {recent.map((word, index) => (
            <View key={word.id}>
              {index > 0 && <View style={styles.divider} />}
              <WordRow
                screen="recent"
                inset={space(4)}
                onOpen={open}
                word={{
                  id: word.id,
                  text: word.text,
                  isMastered: mastered.has(word.id),
                  completionStatus: 'done',
                  meanings: word.meaning ? [{ meaning: word.meaning, partOfSpeech: null }] : [],
                }}
              />
            </View>
          ))}
        </View>
      </View>
    </>
  )
}

/** 続けている日数と、ほかのセットの復習 */
function Streak({ data, dueElsewhere }: { data: Dashboard; dueElsewhere: number }) {
  const streak = countStreak(data.activityTimestamps)
  const today = dayKey(new Date())
  const collectedToday = data.activityTimestamps.filter(
    (time) => dayKey(new Date(time)) === today,
  ).length
  return (
    <View>
      <Text variant="caption" tone="muted">
        {streak === 0
          ? '今日の1語から、記録が始まります'
          : collectedToday > 0
            ? `${streak}日つづけて集めています。今日は${collectedToday}語`
            : `${streak}日つづいています。今日も1語集めると${streak + 1}日になります`}
      </Text>
      {dueElsewhere > 0 && (
        <Text variant="caption" tone="muted">
          ほかのセットにも復習が{dueElsewhere}語あります
        </Text>
      )}
    </View>
  )
}

/** 数と足あと。数はすべてのセットを合わせたもの */
function Record({ data }: { data: Dashboard }) {
  const streak = countStreak(data.activityTimestamps)
  const stats = [
    { label: '集めた', value: data.totalWords, unit: '語' },
    { label: '覚えた', value: data.masteredWords, unit: '語' },
    { label: '続けて', value: streak, unit: '日' },
  ]
  return (
    <View style={[styles.paper, styles.record]}>
      <View style={styles.stats}>
        {stats.map((stat, index) => (
          <View
            key={stat.label}
            style={[styles.stat, index > 0 && styles.statDivider]}
            accessible
            accessibilityLabel={`${stat.label} ${stat.value}${stat.unit}`}
          >
            <Text variant="caption" tone="muted">
              {stat.label}
            </Text>
            <Text variant="title" style={styles.number} maxFontSizeMultiplier={1.4}>
              {stat.value}
              <Text variant="caption" tone="muted">
                {` ${stat.unit}`}
              </Text>
            </Text>
          </View>
        ))}
      </View>
      <Footprints timestamps={data.activityTimestamps} />
    </View>
  )
}

// 実物と同じ大きさの場所取り
function HomeSkeleton() {
  return (
    <SkeletonRegion style={styles.skeleton}>
      <Skeleton height={262} radius={radius.card} />
      <Skeleton height={236} radius={radius.card} />
      <Skeleton height={328} radius={radius.card} />
      <Skeleton height={230} radius={radius.card} />
    </SkeletonRegion>
  )
}

const styles = StyleSheet.create({
  paper: {
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paperRaised,
    boxShadow: shadow.paper,
  },
  cascadeCard: { paddingHorizontal: space(3), paddingTop: space(5), paddingBottom: space(1) },
  browse: { alignSelf: 'flex-end', marginTop: space(2) },
  number: { fontVariant: ['tabular-nums'] },
  record: { padding: space(4), gap: space(4) },
  stats: { flexDirection: 'row' },
  stat: { flex: 1, alignItems: 'center' },
  statDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.lineStrong },
  section: { gap: space(1) },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: space(1),
  },
  recent: { overflow: 'hidden' },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: space(4),
    backgroundColor: colors.line,
  },
  skeleton: { gap: space(4) },
})
