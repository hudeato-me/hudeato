import { Platform, Pressable, StyleSheet, Switch, View } from 'react-native'
import { haptics } from '~/lib/haptics'
import { colors, space, TOUCH_TARGET } from '~/theme'
import { Text } from './Text'

/** 見出しと説明の右にスイッチを置く1行。行全体が押せる。 */
export function SwitchRow({
  label,
  detail,
  value,
  onChange,
}: {
  label: string
  detail?: string
  value: boolean
  onChange: (value: boolean) => void
}) {
  const toggle = (next: boolean) => {
    haptics.selection()
    onChange(next)
  }
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      aria-checked={value}
      accessibilityLabel={detail ? `${label}、${detail}` : label}
      onPress={() => toggle(!value)}
      style={styles.row}
    >
      <View style={styles.texts}>
        <Text>{label}</Text>
        {detail && (
          <Text variant="caption" tone="muted">
            {detail}
          </Text>
        )}
      </View>
      {/* 行が読み上げと操作を受け持つので、スイッチは見た目だけ */}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <Switch
          value={value}
          trackColor={{ false: colors.lineStrong, true: colors.ink }}
          thumbColor={colors.paperRaised}
          ios_backgroundColor={colors.lineStrong}
          // react-native-web だけの指定。オンの丸の色
          {...(Platform.OS === 'web' ? { activeThumbColor: colors.paperRaised, tabIndex: -1 } : null)}
        />
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: TOUCH_TARGET + space(2),
    paddingVertical: space(2),
  },
  texts: { flex: 1, gap: space(0.5) },
})
