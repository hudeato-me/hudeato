import { StyleSheet, View } from 'react-native'
import { colors, radius, space } from '~/theme'
import { Icon } from './Icon'
import { Text } from './Text'

/** 送信に失敗した理由。何をすればよいかまで書く。 */
export function FormError({ message }: { message: string }) {
  if (!message) return null
  return (
    <View style={styles.box} accessibilityLiveRegion="assertive" role="alert">
      <Icon name="alert-circle" size={18} color={colors.danger} />
      <Text variant="label" tone="danger" style={styles.text}>
        {message}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space(2),
    padding: space(3),
    borderRadius: radius.control,
    backgroundColor: colors.dangerSoft,
  },
  text: { flex: 1 },
})
