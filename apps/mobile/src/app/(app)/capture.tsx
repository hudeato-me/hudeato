import { useLocalSearchParams } from 'expo-router'
import { StyleSheet } from 'react-native'
import { space } from '~/theme'
import { Button } from '~/ui/Button'
import { Card } from '~/ui/Card'
import { EmptyState } from '~/ui/EmptyState'
import { goBack, Screen } from '~/ui/Screen'
import { Text } from '~/ui/Text'

// アプリ内の「集める」と hudeato://capture?text=&url=&title=&context= の共通の入口
export default function CaptureScreen() {
  const { text, title, url } = useLocalSearchParams<{
    text?: string
    url?: string
    title?: string
    context?: string
  }>()

  return (
    <Screen title="集める" leading="close">
      {text ? (
        <Card style={styles.received}>
          <Text variant="title" font="word" selectable>
            {text}
          </Text>
          {(title || url) && (
            <Text variant="caption" tone="muted" numberOfLines={2}>
              {[title, url].filter(Boolean).join('\n')}
            </Text>
          )}
        </Card>
      ) : null}
      <EmptyState
        icon="edit-3"
        title="言葉の登録は準備中です"
        description="出会った言葉を、ここで集められるようになります。"
        action={<Button label="閉じる" variant="secondary" onPress={goBack} />}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({ received: { gap: space(2) } })
