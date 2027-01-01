import { StyleSheet, View } from 'react-native'
import { radius, space } from '~/theme'
import { Card } from '~/ui/Card'
import { ErrorState } from '~/ui/ErrorState'
import { ListRow } from '~/ui/ListRow'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { useWordSets } from './WordSetProvider'

/** セットを選ぶ一覧。末尾に「新しいセットを作る」を置く。 */
export function WordSetList({
  onSelect,
  onCreate,
}: {
  onSelect?: () => void
  onCreate: () => void
}) {
  const { wordSets, selectedSet, selectWordSet, status, refetch, isRefetching } = useWordSets()

  if (status === 'loading') {
    return (
      <SkeletonRegion style={styles.skeleton}>
        <Skeleton height={56} radius={radius.card} />
        <Skeleton height={56} radius={radius.card} />
      </SkeletonRegion>
    )
  }
  if (status === 'error') {
    return (
      <ErrorState title="セットを読み込めませんでした" onRetry={refetch} isRetrying={isRefetching} />
    )
  }

  return (
    <Card style={styles.card}>
      <View accessibilityRole="radiogroup" accessibilityLabel="使うセット">
        {wordSets.map((set) => (
          <ListRow
            key={set.id}
            title={set.name}
            selected={set.id === selectedSet?.id}
            onPress={() => {
              selectWordSet(set.id)
              onSelect?.()
            }}
          />
        ))}
      </View>
      <ListRow title="新しいセットを作る" icon="plus" onPress={onCreate} last />
    </Card>
  )
}

const styles = StyleSheet.create({
  card: { padding: 0 },
  skeleton: { gap: space(2) },
})
