import { Button } from '~/ui/Button'
import { EmptyState } from '~/ui/EmptyState'
import type { IconName } from '~/ui/Icon'
import { goBack, Screen } from '~/ui/Screen'

/** まだ中身の無い画面。見出しと戻る操作だけを持つ。 */
export function Placeholder({
  title,
  icon,
  description,
  leading = 'back',
}: {
  title: string
  icon: IconName
  description: string
  leading?: 'back' | 'close'
}) {
  return (
    <Screen title={title} leading={leading}>
      <EmptyState
        icon={icon}
        title="この画面は準備中です"
        description={description}
        action={<Button label="戻る" variant="secondary" onPress={goBack} />}
      />
    </Screen>
  )
}
