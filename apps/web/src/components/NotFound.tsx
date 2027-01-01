import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { LuFileQuestion } from 'react-icons/lu'
import { Button, buttonClassName } from '~/components/ui/Button'
import { EmptyState } from '~/components/ui/EmptyState'
import { HapticOverlay } from '~/components/ui/haptic'

export function NotFound({ children }: { children?: ReactNode }) {
  return (
    <div className="flex min-h-[70dvh] items-center justify-center">
      <EmptyState
        headingLevel="h1"
        icon={<LuFileQuestion />}
        title="このページは見つかりません"
        description={children ?? '移動または削除されたか、URL が間違っている可能性があります。'}
        action={
          <Link to="/dashboard" className={buttonClassName()}>
            ホームへ
            <HapticOverlay />
          </Link>
        }
        secondaryAction={
          <Button variant="ghost" onClick={() => window.history.back()}>
            前の画面に戻る
          </Button>
        }
      />
    </div>
  )
}
