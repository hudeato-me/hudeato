import { StyleSheet } from 'react-native'
import { radius, space } from '~/theme'
import { Screen } from '~/ui/Screen'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'

/** ログイン状態が分かるまでの骨組み。 */
export function LaunchScreen() {
  return (
    <Screen bottomInset>
      <SkeletonRegion style={styles.region}>
        <Skeleton width={140} height={34} />
        <Skeleton height={120} radius={radius.card} />
        <Skeleton height={72} radius={radius.card} />
        <Skeleton height={72} radius={radius.card} />
      </SkeletonRegion>
    </Screen>
  )
}

const styles = StyleSheet.create({ region: { gap: space(4), paddingTop: space(4) } })
