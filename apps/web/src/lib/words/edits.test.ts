import type { WordMutationRequest } from '@hudeato/schema'
import { describe, expect, it } from 'vitest'
import type { WordWithDetails } from '~/types'
import {
  createEditStore,
  nextSlot,
  removeMeaning,
  setMeaningField,
  setWordField,
  toPayload,
  toDraft,
  withChanges,
} from './edits'

const meaning = (id: string, slot: number, text: string) => ({
  id,
  slot,
  meaning: text,
  partOfSpeech: null,
  phonetic: null,
  example: null,
  collocation: null,
  synonym: null,
  etymology: null,
  source: null,
  isRemembered: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

const word = (meanings = [meaning('m1', 1, '走る')]) =>
  ({
    id: 'w1',
    text: 'run',
    locationLabel: null,
    imageKey: null,
    meanings,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }) as unknown as WordWithDetails

function setup(initial = word()) {
  let server = initial
  const sent: WordMutationRequest[] = []
  let failures = 0
  const store = createEditStore({
    load: async () => server,
    save: async (_, __, body) => {
      if (failures > 0) {
        failures--
        throw new Error('offline')
      }
      sent.push(body)
    },
    saved: (_, next) => {
      server = next
    },
  })
  return {
    store,
    sent,
    failNext: () => failures++,
    /** AI などが裏で書き換えた */
    replaceServer: (next: WordWithDetails) => (server = next),
  }
}

describe('変更の当て方', () => {
  it('何度当てても同じ結果になる', () => {
    const changes = [setMeaningField('new', 'meaning', '経営する'), setMeaningField('new', 'meaning', '経営する')]
    expect(withChanges(word(), changes).meanings.map((m) => [m.id, m.slot, m.meaning])).toEqual([
      ['m1', 1, '走る'],
      ['new', 2, '経営する'],
    ])
  })

  it('空けた番号を次に使う', () => {
    expect(nextSlot([{ slot: 2 }])).toBe(1)
    expect(nextSlot([1, 2, 3, 4, 5].map((slot) => ({ slot })))).toBeNull()
  })

  it('意味が無い・空の言葉は空欄を認めて送る', () => {
    expect(toPayload(toDraft(word([]))).autoComplete).toBe(true)
    expect(toPayload(toDraft(word())).autoComplete).toBe(false)
  })
})

describe('保存', () => {
  it('送る直前の最新の言葉に変更を当てる', async () => {
    const { store, sent, replaceServer } = setup(word([]))
    replaceServer(word([meaning('ai', 1, 'AI が書いた意味')]))
    store.edit('set', 'w1', setWordField('locationLabel', '京都'))
    await store.settled('w1')
    expect(sent[0]).toMatchObject({ locationLabel: '京都', meanings: [{ id: 'ai' }] })
    expect(store.get('w1')).toMatchObject({ status: 'saved', changes: [] })
  })

  it('失敗しても変更を持ち続け、再試行でまとめて送る', async () => {
    const { store, sent, failNext } = setup()
    failNext()
    store.edit('set', 'w1', setMeaningField('m1', 'example', 'I run.'))
    await store.settled('w1')
    expect(store.get('w1')?.status).toBe('error')
    expect(store.get('w1')?.changes).toHaveLength(1)

    store.retry('w1')
    await store.settled('w1')
    expect(sent[0].meanings[0]).toMatchObject({ example: 'I run.' })
    expect(store.get('w1')?.status).toBe('saved')
  })

  it('保存中に重ねた変更は、続けて送る', async () => {
    const { store, sent } = setup()
    store.edit('set', 'w1', setWordField('text', 'ran'))
    store.edit('set', 'w1', removeMeaning('m1'))
    await store.settled('w1')
    expect(sent.at(-1)).toMatchObject({ text: 'ran', meanings: [] })
  })
})
