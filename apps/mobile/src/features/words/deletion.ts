// 削除はすぐ画面から消し、取り消せる時間が過ぎてからサーバーに送る。
// 取り消しは、消していないものを戻すだけなので必ず成功する。
import type { QueryClient } from '@tanstack/react-query'
import { AppState } from 'react-native'
import { client, parseResponse } from '~/lib/api-client'
import { haptics } from '~/lib/haptics'
import { createStore } from '~/lib/store'
import type { useToast } from '~/ui/Toast'
import { refreshWords, removeFromCaches } from './queries'

type Pending = { setId: string; wordId: string; text: string }

type DeletionState = {
  hidden: ReadonlySet<string>
  /** 取り消して戻ってきた言葉。来た方向から滑り込ませる */
  restored: ReadonlySet<string>
}

const TOAST_ID = 'delete-word'

export function createDeletionStore(queryClient: QueryClient, toast: ReturnType<typeof useToast>) {
  const store = createStore<DeletionState>({ hidden: new Set(), restored: new Set() })
  let pending: Pending[] = []
  let generation = 0

  const unhide = (wordIds: string[], restored: boolean) =>
    store.set((state) => {
      const hidden = new Set(state.hidden)
      wordIds.forEach((id) => hidden.delete(id))
      return {
        hidden,
        restored: restored ? new Set([...state.restored, ...wordIds]) : state.restored,
      }
    })

  const remove = async ({ setId, wordId, text }: Pending) => {
    try {
      await parseResponse(
        client.api.v1.sets[':setId'].words[':wordId'].$delete({ param: { setId, wordId } }),
      )
      removeFromCaches(queryClient, setId, wordId)
      refreshWords(queryClient, setId)
    } catch {
      toast.show({ tone: 'danger', message: `「${text}」を削除できませんでした` })
    } finally {
      unhide([wordId], false)
    }
  }

  const commit = () => {
    const targets = pending
    pending = []
    generation += 1
    targets.forEach((target) => void remove(target))
  }

  const subscription = AppState.addEventListener('change', (status) => {
    if (status === 'background' && pending.length > 0) {
      commit()
      toast.dismiss(TOAST_ID)
    }
  })

  return {
    ...store,

    schedule(target: Pending) {
      haptics.warning()
      pending = [...pending.filter((item) => item.wordId !== target.wordId), target]
      store.set((state) => ({
        hidden: new Set([...state.hidden, target.wordId]),
        restored: new Set([...state.restored].filter((id) => id !== target.wordId)),
      }))
      const current = ++generation
      toast.show({
        id: TOAST_ID,
        message:
          pending.length === 1
            ? `「${target.text}」を削除しました`
            : `${pending.length}件の言葉を削除しました`,
        action: {
          label: '取り消す',
          onAction: () => {
            const restored = pending.map((item) => item.wordId)
            pending = []
            generation += 1
            unhide(restored, true)
          },
        },
        // 同じ通知を出し直した分は数えない（最後の1枚が閉じたら確定する）
        onClose: () => {
          if (current === generation) commit()
        },
      })
    },

    dispose() {
      subscription.remove()
      commit()
    },
  }
}

export type DeletionStore = ReturnType<typeof createDeletionStore>
