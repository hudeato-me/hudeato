import { router } from 'expo-router'
import { WordSetGate } from '~/features/word-sets/WordSetGate'
import { WordSetSwitcher } from '~/features/word-sets/WordSetSwitcher'
import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import { Screen } from '~/ui/Screen'

export default function StudyScreen() {
  return (
    <Screen title="学習" actions={<WordSetSwitcher />}>
      <WordSetGate>
        <EmptyState
          icon="book-open"
          title="集めた言葉を思い出す"
          description="4択のクイズか、めくる単語帳で。"
          action={
            <>
              <Button label="クイズを始める" onPress={() => router.push('/quiz')} />
              <Button label="単語帳をめくる" variant="secondary" onPress={() => router.push('/cards')} />
              <Button label="言葉を眺める" variant="ghost" onPress={() => router.push('/browse')} />
            </>
          }
        />
      </WordSetGate>
    </Screen>
  )
}
