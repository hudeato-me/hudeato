import { StyleSheet } from 'react-native'
import { haptics } from '~/lib/haptics'
import { colors, radius, space, TOUCH_TARGET } from '~/theme'
import { Icon } from '~/ui/Icon'
import { PressableScale } from '~/ui/PressableScale'
import { Skeleton } from '~/ui/Skeleton'
import { Text } from '~/ui/Text'
import { useWordSets } from './WordSetProvider'

/** 見出しの右に置く、今のセット名。押すと切り替えのシートが開く。 */
export function WordSetSwitcher() {
  const { selectedSet, status, openSetSheet } = useWordSets()

  if (status === 'loading') return <Skeleton width={112} height={TOUCH_TARGET} radius={radius.pill} />

  const label = selectedSet?.name ?? (status === 'error' ? '未取得' : 'セットを作る')
  return (
    <PressableScale
      accessibilityLabel={selectedSet ? `セット: ${label}` : label}
      accessibilityHint="セットの一覧を開きます"
      onPress={() => {
        haptics.press()
        openSetSheet(selectedSet || status === 'error' ? 'pick' : 'create')
      }}
      style={styles.chip}
    >
      <Text variant="label" tone="soft" numberOfLines={1} maxFontSizeMultiplier={1.4} style={styles.name}>
        {label}
      </Text>
      <Icon name="chevron-down" size={16} color={colors.inkMuted} />
    </PressableScale>
  )
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    minHeight: TOUCH_TARGET,
    maxWidth: 200,
    paddingHorizontal: space(4),
    borderRadius: radius.pill,
    backgroundColor: colors.wash,
  },
  name: { flexShrink: 1 },
})
