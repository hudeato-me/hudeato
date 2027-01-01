import { router, Stack } from 'expo-router'
import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import { Screen } from '~/ui/Screen'

export default function NotFoundScreen() {
  return (
    <Screen bottomInset>
      <Stack.Screen options={{ title: '見つかりません' }} />
      <EmptyState
        icon="map"
        title="ページが見つかりません"
        description="移動したか、消された可能性があります。"
        action={<Button label="ホームへ戻る" onPress={() => router.replace('/')} />}
      />
    </Screen>
  )
}
