import Constants from 'expo-constants'
import { StyleSheet, View } from 'react-native'
import { WordSetList } from '~/features/word-sets/WordSetList'
import { useWordSets } from '~/features/word-sets/WordSetProvider'
import { useCurrentUser } from '~/lib/session'
import { useLogout } from '~/lib/use-logout'
import { space } from '~/theme'
import { Card } from '~/ui/Card'
import { confirm } from '~/ui/confirm'
import { ListRow } from '~/ui/ListRow'
import { Screen } from '~/ui/Screen'
import { Text } from '~/ui/Text'

export default function SettingsScreen() {
  const user = useCurrentUser()
  const { openSetSheet } = useWordSets()
  const { logout, isLoggingOut } = useLogout()

  const confirmLogout = async () => {
    const accepted = await confirm({
      title: 'ログアウトしますか',
      message: '集めた言葉は消えません。この端末に残した控えだけを消します。',
      confirmLabel: 'ログアウト',
      destructive: true,
    })
    if (accepted) await logout()
  }

  return (
    <Screen title="設定">
      <Section label="使うセット">
        <WordSetList onCreate={() => openSetSheet('create')} />
      </Section>
      <Section label="アカウント">
        <Card style={styles.list}>
          <ListRow title={user.name} detail={user.email} icon="user" />
          <ListRow
            title={isLoggingOut ? 'ログアウトしています' : 'ログアウト'}
            icon="log-out"
            tone="danger"
            onPress={isLoggingOut ? undefined : () => void confirmLogout()}
            last
          />
        </Card>
      </Section>
      <Text variant="caption" tone="muted" align="center">
        hudeato {Constants.expoConfig?.version}
      </Text>
    </Screen>
  )
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="label" tone="muted" accessibilityRole="header" style={styles.sectionLabel}>
        {label}
      </Text>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: space(2), marginBottom: space(2) },
  sectionLabel: { paddingHorizontal: space(1) },
  list: { padding: 0 },
})
