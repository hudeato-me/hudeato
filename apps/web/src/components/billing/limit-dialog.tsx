import { PLAN_LIMITS, type LimitExceededError } from '@hudeato/schema'
import { useRouter } from '@tanstack/react-router'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { Button } from '~/components/ui/Button'
import { Dialog } from '~/components/ui/Dialog'
import { limitOf } from '~/lib/api-error'
import { haptic } from '~/lib/haptic'
import { surfaceStack } from '~/lib/surface-history'

/** 上限の知らせ。SSE の知らせにはプランと上限値が無いので、省略できる */
export type LimitNotice = Pick<LimitExceededError, 'limit'> &
  Partial<Pick<LimitExceededError, 'plan' | 'max'>>

export interface LimitDialogApi {
  open: (notice: LimitNotice) => void
  /** 上限が原因の失敗ならダイアログを出して true。それ以外は何もせず false */
  handle: (error: unknown) => boolean
}

const LimitDialogContext = createContext<LimitDialogApi | null>(null)

export function useLimitDialog(): LimitDialogApi {
  const api = useContext(LimitDialogContext)
  if (!api) throw new Error('useLimitDialog は LimitDialogProvider の中で使ってください')
  return api
}

const describe = ({ limit, plan = 'free', max }: LimitNotice) => {
  const isFree = plan === 'free'
  const upgrade = isFree ? 'Pro にすると、制限なく集められます。' : ''
  if (limit === 'sets') {
    const count = max ?? PLAN_LIMITS[plan].sets
    return {
      title: `セットは${count}個までです`,
      description: `使っていないセットを削除すると、新しく作れます。${
        isFree ? 'Pro にすると、いくつでも作れます。' : ''
      }`,
    }
  }
  if (limit === 'words') {
    const count = max ?? PLAN_LIMITS[plan].words
    return { title: `言葉は${count}語まで集められます`, description: upgrade }
  }
  const proCount = PLAN_LIMITS.pro.aiCompletionsPerMonth?.toLocaleString('ja-JP')
  return {
    title: '今月の AI 補完を使い切りました',
    description: `意味は自分で書き足せます。${
      isFree ? `Pro なら月に${proCount}回まで使えます。` : '来月になると、また使えます。'
    }`,
  }
}

/** プランの上限に達したとき(402)の共通のダイアログ */
export function LimitDialogProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [notice, setNotice] = useState<LimitNotice | null>(null)
  const [isOpen, setOpen] = useState(false)

  const open = useCallback((next: LimitNotice) => {
    haptic('medium')
    setNotice(next)
    setOpen(true)
  }, [])

  const api = useMemo<LimitDialogApi>(
    () => ({
      open,
      handle: (error) => {
        const limit = limitOf(error)
        if (limit) open(limit)
        return !!limit
      },
    }),
    [open],
  )

  // 閉じる動きの間も文言を保つ
  const copy = notice ? describe(notice) : { title: '', description: '' }
  const canUpgrade = (notice?.plan ?? 'free') === 'free'

  return (
    <LimitDialogContext.Provider value={api}>
      {children}
      <Dialog
        open={isOpen}
        onClose={() => setOpen(false)}
        title={copy.title}
        description={copy.description}
        hideCloseButton
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} data-autofocus>
              閉じる
            </Button>
            {canUpgrade && (
              <Button
                onClick={() => {
                  setOpen(false)
                  // 面の「戻る」の後始末が済んでから移る
                  surfaceStack().afterAllClosed(() => void router.navigate({ to: '/settings', search: { section: 'plan' } }))
                }}
              >
                プランを見る
              </Button>
            )}
          </>
        }
      />
    </LimitDialogContext.Provider>
  )
}
