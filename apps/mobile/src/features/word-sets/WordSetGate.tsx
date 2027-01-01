import { StyleSheet } from 'react-native'
import { radius, space } from '~/theme'
import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import { ErrorState } from '~/ui/ErrorState'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { useWordSets } from './WordSetProvider'

/**
 * セットの中身を出す画面の入口。届くまではスケルトン、取れなければ再試行、
 * 1つも無ければ作る導線を出し、揃っていれば children を表示する。
 */
export function WordSetGate({ children }: { children: React.ReactNode }) {
  const { selectedSet, status, refetch, isRefetching, openSetSheet } = useWordSets()

  if (status === 'loading') {
    return (
      <SkeletonRegion style={styles.skeleton}>
        <Skeleton height={96} radius={radius.card} />
        <Skeleton height={72} radius={radius.card} />
        <Skeleton height={72} radius={radius.card} />
      </SkeletonRegion>
    )
  }
  if (status === 'error') {
    return (
      <ErrorState title="セットを読み込めませんでした" onRetry={refetch} isRetrying={isRefetching} />
    )
  }
  if (!selectedSet) {
    return (
      <EmptyState
        icon="folder-plus"
        title="最初のセットを作りましょう"
        description="言葉はセットに分けて集めます。「英単語」「好きな日本語」など、好きな名前で始められます。"
        action={<Button label="セットを作る" icon="plus" onPress={() => openSetSheet('create')} />}
      />
    )
  }
  return children
}

const styles = StyleSheet.create({ skeleton: { gap: space(3) } })
