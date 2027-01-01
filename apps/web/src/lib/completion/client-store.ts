import type { QueryClient } from '@tanstack/react-query'
import { onUserCacheClear } from '~/lib/query-client'
import { lookupWord, postCompleteStream, postWordStream } from '~/lib/words/api'
import { createCompletionStore, type CompletionStore } from './store'

const stores = new WeakMap<QueryClient, CompletionStore>()

/** この画面で使う唯一の入れ物 */
export function completionStoreFor(queryClient: QueryClient): CompletionStore {
  let store = stores.get(queryClient)
  if (!store) {
    store = createCompletionStore(queryClient, {
      postWord: postWordStream,
      postComplete: postCompleteStream,
      lookup: lookupWord,
    })
    stores.set(queryClient, store)
  }
  return store
}

// 持ち主が変わるとき、読んでいるストリームを止めて忘れる
onUserCacheClear((queryClient) => stores.get(queryClient)?.reset())
