import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { colors, radius, space } from '~/theme'
import { Icon, type IconName } from './Icon'
import { Text } from './Text'

type EmptyStateProps = {
  icon: IconName
  title: string
  description?: string
  /** 次の一手。空状態には必ずボタンを置く */
  action?: React.ReactNode
  children?: React.ReactNode
  style?: StyleProp<ViewStyle>
}

export function EmptyState({ icon, title, description, action, children, style }: EmptyStateProps) {
  return (
    <View style={[styles.container, style]}>
      <View style={styles.badge}>
        <Icon name={icon} size={26} color={colors.inkSoft} />
      </View>
      <View style={styles.texts}>
        <Text variant="heading" align="center" accessibilityRole="header">
          {title}
        </Text>
        {description && (
          <Text variant="label" tone="muted" align="center" style={styles.description}>
            {description}
          </Text>
        )}
      </View>
      {children}
      {action && <View style={styles.action}>{action}</View>}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: space(4),
    paddingHorizontal: space(6),
    paddingVertical: space(12),
  },
  badge: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.wash,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: { alignItems: 'center', gap: space(2), maxWidth: 320 },
  description: { fontWeight: '400' },
  action: { marginTop: space(2), gap: space(3), alignItems: 'center' },
})
