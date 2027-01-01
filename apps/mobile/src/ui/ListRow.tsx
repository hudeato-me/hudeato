import { StyleSheet, View } from 'react-native'
import { haptics } from '~/lib/haptics'
import { colors, space } from '~/theme'
import { Icon, type IconName } from './Icon'
import { PressableScale, type PressableScaleProps } from './PressableScale'
import { Text } from './Text'

type ListRowProps = {
  title: string
  detail?: string
  icon?: IconName
  trailing?: React.ReactNode
  /** 選べる行の選択状態。指定すると選択肢として読み上げる */
  selected?: boolean
  onPress?: PressableScaleProps['onPress']
  /** 下の区切り線を出さない（最後の行） */
  last?: boolean
  tone?: 'ink' | 'danger'
}

/** 設定や選択肢の1行。まとめるときは Card の padding を 0 にして並べる。 */
export function ListRow({
  title,
  detail,
  icon,
  trailing,
  selected,
  onPress,
  last,
  tone = 'ink',
}: ListRowProps) {
  const isChoice = selected !== undefined
  const content = (
    <View style={[styles.row, !last && styles.divider]}>
      {icon && <Icon name={icon} size={20} color={tone === 'danger' ? colors.danger : colors.inkSoft} />}
      <View style={styles.texts}>
        <Text tone={tone}>{title}</Text>
        {detail && (
          <Text variant="caption" tone="muted">
            {detail}
          </Text>
        )}
      </View>
      {trailing}
      {selected && <Icon name="check" size={20} color={colors.accent} />}
    </View>
  )

  if (!onPress) return content
  return (
    <PressableScale
      pressedScale={0.99}
      accessibilityRole={isChoice ? 'radio' : 'button'}
      accessibilityState={isChoice ? { checked: selected } : undefined}
      aria-checked={isChoice ? selected : undefined}
      accessibilityLabel={detail ? `${title}、${detail}` : title}
      onPress={(event) => {
        if (isChoice) haptics.selection()
        else haptics.press()
        onPress(event)
      }}
    >
      {content}
    </PressableScale>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 56,
    paddingVertical: space(3),
    marginHorizontal: space(4),
  },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  texts: { flex: 1, gap: space(0.5) },
})
