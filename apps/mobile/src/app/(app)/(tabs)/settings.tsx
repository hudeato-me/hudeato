import Constants from 'expo-constants'
import * as WebBrowser from 'expo-web-browser'
import { useState } from 'react'
import { Platform, StyleSheet } from 'react-native'
import { ChangePasswordSheet } from '~/features/settings/ChangePasswordSheet'
import { DeleteAccountSheet } from '~/features/settings/DeleteAccountSheet'
import { useBillingMe, useHasPassword } from '~/features/settings/queries'
import { Section } from '~/features/settings/Section'
import { useLocalWork } from '~/features/settings/local-work'
import { UsageSection } from '~/features/settings/UsageSection'
import { WordSetList } from '~/features/word-sets/WordSetList'
import { useWordSets } from '~/features/word-sets/WordSetProvider'
import { usePreferences } from '~/lib/preferences'
import { useCurrentUser } from '~/lib/session'
import { useLogout } from '~/lib/use-logout'
import { webBaseUrl } from '~/lib/web-url'
import { colors, space } from '~/theme'
import { Card } from '~/ui/Card'
import { confirm } from '~/ui/confirm'
import { Icon } from '~/ui/Icon'
import { ListRow } from '~/ui/ListRow'
import { Screen } from '~/ui/Screen'
import { SwitchRow } from '~/ui/SwitchRow'
import { Text } from '~/ui/Text'
import { useToast } from '~/ui/Toast'

const DOCUMENTS = [
  { title: '利用規約', path: '/terms', icon: 'file-text' },
  { title: 'プライバシーポリシー', path: '/privacy', icon: 'shield' },
] as const

export default function SettingsScreen() {
  const user = useCurrentUser()
  const { openSetSheet } = useWordSets()
  const { logout, isLoggingOut } = useLogout()
  const localWork = useLocalWork()
  const [isSending, setSending] = useState(false)
  const { preferences, updatePreferences } = usePreferences()
  const billing = useBillingMe()
  const hasPassword = useHasPassword()
  const toast = useToast()
  const [sheet, setSheet] = useState<'password' | 'delete' | null>(null)

  const confirmLogout = async () => {
    // 端末の分を消す前に、送れていない記録を送り切る
    setSending(true)
    const unsent = await localWork.send()
    setSending(false)
    const accepted = await confirm({
      title: 'ログアウトしますか',
      message: unsent
        ? `まだ送れていない言葉や学習の記録が${unsent}件あります。ログアウトすると消えます。`
        : '集めた言葉は消えません。この端末に残した控えだけを消します。',
      confirmLabel: unsent ? '消してログアウト' : 'ログアウト',
      destructive: true,
    })
    if (accepted) await logout(localWork.stop)
  }

  const openDocument = async (path: string) => {
    try {
      await WebBrowser.openBrowserAsync(`${webBaseUrl}${path}`)
    } catch {
      toast.show({ tone: 'danger', message: 'ページを開けませんでした' })
    }
  }

  const openDelete = () => {
    // パスワードで登録した人かどうかで、確認の仕方が変わる
    if (hasPassword.data === undefined) {
      void hasPassword.refetch()
      toast.show({
        id: 'account',
        tone: 'danger',
        message: 'アカウントを確認できませんでした。通信環境を確かめて、もう一度押してください',
      })
      return
    }
    setSheet('delete')
  }

  return (
    <Screen title="設定">
      <Section label="使うセット">
        <WordSetList onCreate={() => openSetSheet('create')} />
      </Section>

      <Section label="手ざわり">
        <Card style={styles.switches}>
          {Platform.OS !== 'web' && (
            <SwitchRow
              label="触覚"
              detail="押したときや正解したときの振動"
              value={preferences.haptics}
              onChange={(haptics) => updatePreferences({ haptics })}
            />
          )}
          <SwitchRow
            label="音"
            detail="学習中の発音の自動再生と、正誤の音"
            value={preferences.sound}
            onChange={(sound) => updatePreferences({ sound })}
          />
        </Card>
      </Section>

      <UsageSection />

      <Section label="アカウント">
        <Card style={styles.list}>
          <ListRow title={user.name} detail={user.email} icon="user" />
          {hasPassword.data && (
            <ListRow
              title="パスワードを変える"
              icon="lock"
              trailing={<Chevron />}
              onPress={() => setSheet('password')}
            />
          )}
          <ListRow
            title={isLoggingOut ? 'ログアウトしています' : 'ログアウト'}
            icon="log-out"
            onPress={isLoggingOut || isSending ? undefined : () => void confirmLogout()}
            last
          />
        </Card>
      </Section>

      <Section label="このアプリについて">
        <Card style={styles.list}>
          {DOCUMENTS.map((document, index) => (
            <ListRow
              key={document.path}
              title={document.title}
              icon={document.icon}
              trailing={<Icon name="external-link" size={16} color={colors.inkFaint} />}
              onPress={() => void openDocument(document.path)}
              last={index === DOCUMENTS.length - 1}
            />
          ))}
        </Card>
      </Section>

      <Card style={styles.list}>
        <ListRow title="アカウントを削除する" icon="trash-2" tone="danger" onPress={openDelete} last />
      </Card>

      <Text variant="caption" tone="muted" align="center">
        hudeato {Constants.expoConfig?.version}
      </Text>

      <ChangePasswordSheet visible={sheet === 'password'} onClose={() => setSheet(null)} />
      <DeleteAccountSheet
        visible={sheet === 'delete'}
        hasPassword={hasPassword.data ?? true}
        isPro={billing.data?.plan === 'pro'}
        onClose={() => setSheet(null)}
      />
    </Screen>
  )
}

function Chevron() {
  return <Icon name="chevron-right" size={18} color={colors.inkFaint} />
}

const styles = StyleSheet.create({
  list: { padding: 0 },
  switches: { paddingVertical: space(1) },
})
