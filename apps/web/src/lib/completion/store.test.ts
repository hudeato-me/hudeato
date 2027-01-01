import type { CompletionStreamEvent, WordListItem, WordTextsResponse } from '@hudeato/schema'
import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { wordKeys } from '~/lib/words/keys'
import { flattenList, type WordListData } from '~/lib/words/list-cache'
import { wordRenderKey } from '~/lib/words/word-keys'
import { createCompletionStore, type CompletionApi } from './store'

const SET_ID = 'set-1'

const sse = (events: CompletionStreamEvent[], status = 201) =>
  new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), { status })

const row = (meaning: string) => ({
  id: 'm1',
  slot: 1,
  meaning,
  partOfSpeech: '形容詞',
  phonetic: null,
  example: null,
  collocation: null,
  synonym: null,
  etymology: null,
  source: null,
  isRemembered: false,
})

const created: CompletionStreamEvent = { type: 'created', wordId: 'w1', completionStatus: 'pending' }
const done: CompletionStreamEvent = {
  type: 'done',
  meanings: [row('穏やかな')],
  completionStatus: 'done',
}

const setup = (api: Partial<CompletionApi>) => {
  const queryClient = new QueryClient()
  queryClient.setQueryData<WordListData>(wordKeys.list(SET_ID, 'all', ''), {
    pages: [{ items: [], nextCursor: null }],
    pageParams: [null],
  })
  const store = createCompletionStore(queryClient, {
    postWord: async () => sse([created, done]),
    postComplete: async () => sse([done], 200),
    lookup: async () => ({ existing: null }),
    ...api,
  })
  const list = (): WordListItem[] =>
    flattenList(queryClient.getQueryData<WordListData>(wordKeys.list(SET_ID, 'all', '')), new Set())
  return { store, list }
}

describe('createCompletionStore', () => {
  it('送る前に一覧へ足し、保存されたら同じ行のまま id を差し替えて意味を入れる', async () => {
    const { store, list } = setup({
      postWord: async () =>
        sse([created, { type: 'partial', meanings: [{ meaning: '穏' }] }, done]),
    })
    const handle = store.collect({ setId: SET_ID, text: 'serene' })
    expect(list().map((item) => [item.id, item.completionStatus])).toEqual([[handle.key, 'pending']])

    const entry = await handle.finished
    await expect(handle.saved).resolves.toBe('w1')
    expect(entry.phase).toBe('done')
    expect(store.get('w1')).toBe(entry)
    expect(wordRenderKey('w1')).toBe(handle.key)
    expect(list()).toMatchObject([
      { id: 'w1', completionStatus: 'done', meanings: [{ meaning: '穏やかな' }] },
    ])
  })

  it('一覧を開いていなくても、眺める面の言葉は id を差し替えて1つのまま', async () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData<WordTextsResponse>(wordKeys.texts(SET_ID), { items: [] })
    const store = createCompletionStore(queryClient, {
      postWord: async () => sse([created, done]),
      postComplete: async () => sse([done], 200),
      lookup: async () => ({ existing: null }),
    })
    await store.collect({ setId: SET_ID, text: 'serene' }).finished
    expect(queryClient.getQueryData<WordTextsResponse>(wordKeys.texts(SET_ID))?.items).toEqual([
      { id: 'w1', text: 'serene', isMastered: false },
    ])
  })

  it('上限（402）なら足した言葉を取り消し、上限の内容を持つ', async () => {
    const limit = { error: 'limit_exceeded', limit: 'words', plan: 'free', max: 500 }
    const { store, list } = setup({ postWord: async () => Response.json(limit, { status: 402 }) })
    const handle = store.collect({ setId: SET_ID, text: 'serene' })
    const entry = await handle.finished
    expect(entry.phase).toBe('rejected')
    expect(entry.limit).toEqual(limit)
    expect(list()).toEqual([])
    await expect(handle.saved).resolves.toBeNull()
  })

  it('保存の知らせのあとで切れたら、補完中のまま引き継ぐ', async () => {
    const { store, list } = setup({ postWord: async () => sse([created]) })
    const entry = await store.collect({ setId: SET_ID, text: 'serene' }).finished
    expect(entry.phase).toBe('handedOff')
    expect(list()).toMatchObject([{ id: 'w1', completionStatus: 'pending' }])
  })

  it('知らせの前に切れても、保存されていればその言葉を引き継ぐ', async () => {
    const lookup = vi.fn(async () => ({ existing: { id: 'w9' } }))
    const { store, list } = setup({ postWord: async () => sse([]), lookup })
    const entry = await store.collect({ setId: SET_ID, text: 'serene' }).finished
    expect(lookup).toHaveBeenCalledWith(SET_ID, 'serene')
    expect(entry).toMatchObject({ phase: 'handedOff', wordId: 'w9' })
    expect(list()).toMatchObject([{ id: 'w9' }])
  })

  it('AI の上限では、保存した言葉を完了にする', async () => {
    const { store, list } = setup({
      postWord: async () =>
        sse([
          created,
          { type: 'error', message: '上限', retrying: false, limit: 'aiCompletions' },
        ]),
    })
    const entry = await store.collect({ setId: SET_ID, text: 'serene' }).finished
    expect(entry.phase).toBe('limited')
    expect(list()).toMatchObject([{ id: 'w1', completionStatus: 'done' }])
  })

  it('再補完は書いている間に重ねて送らない', async () => {
    const postComplete = vi.fn(async () => sse([done], 200))
    const { store } = setup({ postComplete })
    const first = store.complete({ setId: SET_ID, wordId: 'w1' }, { prompt: null })
    store.complete({ setId: SET_ID, wordId: 'w1' }, { prompt: null })
    await first.finished
    expect(postComplete).toHaveBeenCalledOnce()
    expect(store.get('w1')?.phase).toBe('done')
  })
})
