import type { WordRecompleteRequest } from '@hudeato/schema'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback, useSyncExternalStore } from 'react'
import { useLimitDialog } from '~/components/billing/limit-dialog'
import { completionStoreFor } from '~/lib/completion/client-store'
import type { CompletionEntry } from '~/lib/completion/state'
import type { CollectInput, CompletionHandle } from '~/lib/completion/store'

export type { CompletionEntry, CompletionPhase } from '~/lib/completion/state'
export { isWriting } from '~/lib/completion/state'
export type { CollectInput, CompletionHandle } from '~/lib/completion/store'

/**
 * 言葉を集める・補完し直す。呼んだ瞬間に一覧へ足し、AI が書く様子は useCompletion で読む。
 * 呼んだ部品が消えても、ストリームは読み続ける。上限に達したら共通のダイアログを出す。
 */
export function useCompletionStream() {
  const queryClient = useQueryClient()
  const limitDialog = useLimitDialog()

  const watch = useCallback(
    (handle: CompletionHandle) => {
      void handle.finished.then((entry) => {
        if (entry.limit) limitDialog.open(entry.limit)
        else if (entry.phase === 'limited') limitDialog.open({ limit: 'aiCompletions' })
      })
      return handle
    },
    [limitDialog],
  )

  const collect = useCallback(
    (input: CollectInput) => watch(completionStoreFor(queryClient).collect(input)),
    [queryClient, watch],
  )

  // targets を渡すと、その欄だけを書き直してもらう
  const complete = useCallback(
    (
      target: { setId: string; wordId: string; text?: string },
      prompt: string | null = null,
      targets?: WordRecompleteRequest['targets'],
    ) => watch(completionStoreFor(queryClient).complete(target, { prompt, targets })),
    [queryClient, watch],
  )

  return { collect, complete }
}

const subscribeTo = (queryClient: QueryClient) => (listener: () => void) =>
  completionStoreFor(queryClient).subscribe(listener)

/** 書きかけの状態。CompletionHandle の key か、言葉の id で引く */
export function useCompletion(keyOrWordId: string | null | undefined): CompletionEntry | undefined {
  const queryClient = useQueryClient()
  const subscribe = useCallback(
    (listener: () => void) => subscribeTo(queryClient)(listener),
    [queryClient],
  )
  return useSyncExternalStore(
    subscribe,
    () => (keyOrWordId ? completionStoreFor(queryClient).get(keyOrWordId) : undefined),
    () => undefined,
  )
}
