import type { StyleProp, ViewStyle } from 'react-native'
import { Button } from './Button'
import { EmptyState } from './EmptyState'

type ErrorStateProps = {
  /** 何が起きたか */
  title: string
  /** どうすればよいか */
  description?: string
  onRetry: () => void
  isRetrying?: boolean
  style?: StyleProp<ViewStyle>
}

export function ErrorState({
  title,
  description = '通信環境を確認して、もう一度お試しください。',
  onRetry,
  isRetrying,
  style,
}: ErrorStateProps) {
  return (
    <EmptyState
      icon="cloud-off"
      title={title}
      description={description}
      style={style}
      action={
        <Button
          label="もう一度試す"
          loadingLabel="試しています"
          variant="secondary"
          icon="rotate-cw"
          loading={isRetrying}
          onPress={onRetry}
        />
      }
    />
  )
}
