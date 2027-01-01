import { StyleSheet, View } from 'react-native'
import { space } from '~/theme'
import { Text } from '~/ui/Text'

export function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="label" tone="muted" accessibilityRole="header" style={styles.label}>
        {label}
      </Text>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: space(2), marginBottom: space(2) },
  label: { paddingHorizontal: space(1) },
})
