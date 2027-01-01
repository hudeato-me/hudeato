import { router } from 'expo-router'
import { StyleSheet } from 'react-native'
import { useStudySummary, useWordTexts } from '~/features/study/queries'
import { StudyCards } from '~/features/study/StudyCards'
import { TodayCard } from '~/features/study/TodayCard'
import { WordSetGate } from '~/features/word-sets/WordSetGate'
import { useWordSets } from '~/features/word-sets/WordSetProvider'
import { WordSetSwitcher } from '~/features/word-sets/WordSetSwitcher'
import { radius, space } from '~/theme'
import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import { ErrorState } from '~/ui/ErrorState'
import { Screen } from '~/ui/Screen'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'

export default function StudyScreen() {
  return (
    <Screen title="学習" actions={<WordSetSwitcher />}>
      <WordSetGate>
        <Study />
      </WordSetGate>
    </Screen>
  )
}

function Study() {
  const { selectedSet } = useWordSets()
  const { data, isError, refetch, isRefetching } = useWordTexts(selectedSet?.id)
  const summary = useStudySummary(selectedSet?.id)

  if (!data || (data.length > 0 && summary.isPending)) {
    return isError ? (
      <ErrorState
        title="言葉を読み込めませんでした"
        onRetry={() => void refetch()}
        isRetrying={isRefetching}
      />
    ) : (
      <SkeletonRegion style={styles.skeleton}>
        <Skeleton height={232} radius={radius.card} />
        <Skeleton height={230} radius={radius.card} />
        <Skeleton height={118} radius={radius.card} />
        <Skeleton height={118} radius={radius.card} />
      </SkeletonRegion>
    )
  }
  if (data.length === 0) {
    return (
      <EmptyState
        icon="book-open"
        title="復習する言葉は、これから"
        description="気になった言葉を集めると、ここに今日の復習が並びます。"
        action={<Button label="言葉を集める" icon="plus" onPress={() => router.push('/capture')} />}
      />
    )
  }
  return (
    <>
      {summary.data && <TodayCard setName={selectedSet!.name} summary={summary.data} />}
      <StudyCards words={data} unmastered={data.filter((word) => !word.isMastered).length} />
    </>
  )
}

const styles = StyleSheet.create({ skeleton: { gap: space(3) } })
