import { StyleSheet, View } from 'react-native'
import { colors, radius, space } from '~/theme'
import { Button } from '~/ui/Button'
import { Card } from '~/ui/Card'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { Text } from '~/ui/Text'
import { useBillingMe } from './queries'
import { Section } from './Section'

// 上限のこの割合を超えたら、残りが少ないと分かるようにする
const NEAR_LIMIT = 0.9
const format = (value: number) => value.toLocaleString('ja-JP')

export function UsageSection() {
  const { data, isError, refetch, isRefetching } = useBillingMe()

  return (
    <Section label="利用状況">
      <Card style={styles.card}>
        {data ? (
          <>
            {data.billingEnabled && (
              <View style={styles.line}>
                <Text variant="label" tone="soft">
                  プラン
                </Text>
                <Text variant="label">{data.plan === 'pro' ? 'Pro' : '無料'}</Text>
              </View>
            )}
            <Meter
              label="言葉"
              used={data.usage.words}
              limit={data.billingEnabled ? data.limits.words : null}
              unit="語"
            />
            <Meter
              label="セット"
              used={data.usage.sets}
              limit={data.billingEnabled ? data.limits.sets : null}
              unit="個"
            />
            <Meter
              label="今月の AI 補完"
              used={data.usage.aiCompletionsThisMonth}
              limit={data.billingEnabled ? data.limits.aiCompletionsPerMonth : null}
              unit="回"
            />
          </>
        ) : isError ? (
          <View style={styles.error}>
            <Text variant="caption" tone="muted">
              利用状況を読み込めませんでした
            </Text>
            <Button
              label="もう一度試す"
              variant="ghost"
              size="sm"
              loading={isRefetching}
              onPress={() => void refetch()}
            />
          </View>
        ) : (
          <SkeletonRegion style={styles.skeleton}>
            <Skeleton height={20} />
            <Skeleton height={20} />
            <Skeleton height={20} />
          </SkeletonRegion>
        )}
      </Card>
    </Section>
  )
}

function Meter({
  label,
  used,
  limit,
  unit,
}: {
  label: string
  used: number
  limit: number | null
  unit: string
}) {
  const ratio = limit ? Math.min(1, used / limit) : 0
  const isNear = limit !== null && ratio >= NEAR_LIMIT
  const value = limit === null ? `${format(used)} ${unit}` : `${format(used)} / ${format(limit)} ${unit}`

  return (
    <View
      accessible
      accessibilityLabel={`${label}、${value}${isNear ? '、残りわずか' : ''}`}
      style={styles.meter}
    >
      <View style={styles.line}>
        <Text variant="label" tone="soft">
          {label}
        </Text>
        <Text variant="label" tone={isNear ? 'danger' : 'ink'} style={styles.value}>
          {value}
        </Text>
      </View>
      {limit !== null && (
        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              { width: `${ratio * 100}%` },
              isNear && { backgroundColor: colors.danger },
            ]}
          />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { gap: space(4) },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: space(3) },
  meter: { gap: space(1.5) },
  value: { fontVariant: ['tabular-nums'] },
  track: { height: 4, borderRadius: radius.pill, backgroundColor: colors.wash, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.ink },
  error: { alignItems: 'center', gap: space(1) },
  skeleton: { gap: space(4) },
})
