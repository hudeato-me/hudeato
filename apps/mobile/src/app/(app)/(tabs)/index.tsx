import { router } from 'expo-router'
import { useWordSets } from '~/features/word-sets/WordSetProvider'
import { WordSetGate } from '~/features/word-sets/WordSetGate'
import { WordSetSwitcher } from '~/features/word-sets/WordSetSwitcher'
import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import { Screen } from '~/ui/Screen'

export default function HomeScreen() {
  const { selectedSet } = useWordSets()
  return (
    <Screen title="ホーム" actions={<WordSetSwitcher />}>
      <WordSetGate>
        <EmptyState
          icon="feather"
          title={`${selectedSet?.name ?? ''}の歩み`}
          description="集めた言葉の数や、続いた日数がここに並ぶ予定です。"
          action={<Button label="言葉を集める" icon="plus" onPress={() => router.push('/capture')} />}
        />
      </WordSetGate>
    </Screen>
  )
}
