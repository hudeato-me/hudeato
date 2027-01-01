import { router } from 'expo-router'
import { WordSetGate } from '~/features/word-sets/WordSetGate'
import { WordSetSwitcher } from '~/features/word-sets/WordSetSwitcher'
import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import { Screen } from '~/ui/Screen'

export default function ListScreen() {
  return (
    <Screen title="一覧" actions={<WordSetSwitcher />}>
      <WordSetGate>
        <EmptyState
          icon="list"
          title="一覧は準備中です"
          description="集めた言葉を、ここで探して読み返せるようになります。"
          action={<Button label="言葉を集める" icon="plus" onPress={() => router.push('/capture')} />}
        />
      </WordSetGate>
    </Screen>
  )
}
