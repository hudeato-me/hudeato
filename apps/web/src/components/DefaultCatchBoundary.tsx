import { Link, useRouter } from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { useEffect } from 'react'
import { Button, buttonClassName } from '~/components/ui/Button'
import { ErrorState } from '~/components/ui/ErrorState'
import { HapticOverlay } from '~/components/ui/haptic'

export function DefaultCatchBoundary({ error, reset }: ErrorComponentProps) {
  const router = useRouter()

  useEffect(() => {
    console.error('DefaultCatchBoundary Error:', error)
  }, [error])

  return (
    <div className="flex min-h-[70dvh] min-w-0 flex-1 items-center justify-center">
      <ErrorState
        headingLevel="h1"
        title="画面を表示できませんでした"
        description="もう一度読み込んでも直らないときは、ページを再読み込みしてください。"
        onRetry={() => {
          reset()
          void router.invalidate()
        }}
        secondaryAction={
          <>
            {/* 配信の更新で古いファイルが消えた場合は、全体の読み込み直しが要る */}
            <Button variant="secondary" onClick={() => window.location.reload()}>
              ページを再読み込み
            </Button>
            <Link to="/dashboard" className={buttonClassName({ variant: 'ghost' })}>
              ホームへ
              <HapticOverlay />
            </Link>
          </>
        }
      />
    </div>
  )
}
