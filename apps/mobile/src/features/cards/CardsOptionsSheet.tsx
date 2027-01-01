import type { StudyScope } from '@hudeato/schema'
import { StyleSheet, View } from 'react-native'
import { usePreferences } from '~/lib/preferences'
import { space } from '~/theme'
import { SegmentedControl } from '~/ui/SegmentedControl'
import { Sheet } from '~/ui/Sheet'
import { SwitchRow } from '~/ui/SwitchRow'
import { Text } from '~/ui/Text'

const SCOPES = [
  { value: 'all', label: 'すべて' },
  { value: 'unmastered', label: '未習得' },
] as const
const DIRECTIONS = [
  { value: 'wordToMeaning', label: '言葉 → 意味' },
  { value: 'meaningToWord', label: '意味 → 言葉' },
] as const

export function CardsOptionsSheet({
  visible,
  scope,
  onChooseScope,
  onClose,
}: {
  visible: boolean
  /** いまめくっている範囲 */
  scope: StudyScope
  onChooseScope: () => void
  onClose: () => void
}) {
  const { preferences, updatePreferences } = usePreferences()
  const { cards, sound } = preferences

  return (
    <Sheet visible={visible} onClose={onClose} title="めくり方">
      <View style={styles.field}>
        <Text variant="label" tone="muted" aria-hidden accessibilityElementsHidden>
          範囲（変えると最初から）
        </Text>
        <SegmentedControl
          label="めくる範囲。変えると最初から"
          options={SCOPES}
          value={scope}
          onChange={(next) => {
            onChooseScope()
            updatePreferences({ cards: { ...cards, scope: next } })
          }}
        />
      </View>
      <View style={styles.field}>
        <Text variant="label" tone="muted" aria-hidden accessibilityElementsHidden>
          表に出すもの
        </Text>
        <SegmentedControl
          label="表に出すもの"
          options={DIRECTIONS}
          value={cards.direction}
          onChange={(direction) => updatePreferences({ cards: { ...cards, direction } })}
        />
      </View>
      <SwitchRow
        label="発音を自動で再生"
        value={sound}
        onChange={(value) => updatePreferences({ sound: value })}
      />
    </Sheet>
  )
}

const styles = StyleSheet.create({ field: { gap: space(1.5) } })
