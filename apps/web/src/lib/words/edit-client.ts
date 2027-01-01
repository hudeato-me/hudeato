import type { QueryClient } from '@tanstack/react-query'
import { readJson } from '~/lib/api-error'
import { client } from '~/lib/api-client'
import { onUserCacheClear } from '~/lib/query-client'
import type { WordDetailResponse } from '~/types'
import { getWord } from './api'
import { applyWordDetail, invalidateWordCounts } from './cache'
import { createEditStore, type EditStore } from './edits'
import { wordKeys } from './keys'

const words = client.api.v1.sets[':setId'].words

const stores = new WeakMap<QueryClient, EditStore>()

/** この画面で使う唯一の入れ物 */
export function editStoreFor(queryClient: QueryClient): EditStore {
  let store = stores.get(queryClient)
  if (!store) {
    store = createEditStore({
      load: async (setId, wordId) => {
        const { data } = await getWord(setId, wordId)
        if (!data) throw new Error('言葉が見つかりません')
        return data
      },
      save: async (setId, wordId, body) => {
        await readJson<unknown>(await words[':wordId'].$put({ param: { setId, wordId }, json: body }))
      },
      saved: async (setId, word) => {
        queryClient.setQueryData<WordDetailResponse>(wordKeys.single(word.id), {
          error: null,
          data: word,
        } as WordDetailResponse)
        applyWordDetail(queryClient, setId, word)
        invalidateWordCounts(queryClient, setId)
        void queryClient.invalidateQueries({ queryKey: [...wordKeys.bySet(setId), 'search'] })
        // キャッシュの通知が画面に届いてから、重ねていた変更を外す
        await new Promise((resolve) => setTimeout(resolve, 0))
      },
    })
    stores.set(queryClient, store)
  }
  return store
}

// 持ち主が変わるとき、直しかけを忘れる
onUserCacheClear((queryClient) => stores.get(queryClient)?.reset())
