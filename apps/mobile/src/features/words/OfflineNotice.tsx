import { onlineManager } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSession } from '~/lib/session'
import { colors, radius, space } from '~/theme'
import { Icon } from '~/ui/Icon'
import { Text } from '~/ui/Text'

const subscribe = (listener: () => void) => onlineManager.subscribe(listener)

export function useIsOnline() {
  const online = useSyncExternalStore(subscribe, () => onlineManager.isOnline())
  const { state } = useSession()
  return online && !(state.status === 'signedIn' && state.isOffline)
}

/** つながらない間は、見えているのが控えであることを伝える。 */
export function OfflineNotice({
  message = 'オフラインです。前回の内容を表示しています',
}) {
  if (useIsOnline()) return null
  return (
    <View style={styles.notice} accessibilityLiveRegion="polite">
      <Icon name="wifi-off" size={16} color={colors.inkSoft} />
      <Text variant="caption" tone="soft" style={styles.text}>
        {message}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    borderRadius: radius.control,
    backgroundColor: colors.paperSunken,
  },
  text: { flex: 1 },
})
