import type { WordListItem } from '@hudeato/schema'
import { describe, expect, it } from 'vitest'
import {
  flattenList,
  insertListItem,
  matchesList,
  removeListItem,
  updateListItem,
  type WordListData,
} from './list-cache'

const word = (id: string, patch: Partial<WordListItem> = {}): WordListItem => ({
  id,
  text: id,
  isMastered: false,
  completionStatus: 'done',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  meanings: [],
  ...patch,
})

const data = (...pages: WordListItem[][]): WordListData => ({
  pages: pages.map((items) => ({ items, nextCursor: null })),
  pageParams: pages.map(() => null),
})

const ids = (list: WordListData) => flattenList(list, new Set()).map((item) => item.id)

describe('一覧のキャッシュ', () => {
  it('新しい言葉は先頭に入り、同じ id は差し替える', () => {
    const inserted = insertListItem(data([word('a')], [word('b')]), word('n'))
    expect(ids(inserted)).toEqual(['n', 'a', 'b'])
    const replaced = insertListItem(inserted, word('b', { text: 'B' }))
    expect(ids(replaced)).toEqual(['n', 'a', 'b'])
    expect(replaced.pages[1].items[0].text).toBe('B')
  })

  it('対象が無ければ同じ参照を返す', () => {
    const list = data([word('a')])
    expect(updateListItem(list, 'x', (item) => ({ ...item, text: 'X' }))).toBe(list)
    expect(removeListItem(list, 'x')).toBe(list)
  })

  it('変えたページだけを作り直す', () => {
    const list = data([word('a')], [word('b')])
    const removed = removeListItem(list, 'b')
    expect(removed.pages[0]).toBe(list.pages[0])
    expect(ids(removed)).toEqual(['a'])
  })

  it('ページの境目の重なりと、隠した言葉を除く', () => {
    const list = data([word('a'), word('b')], [word('b'), word('c')])
    expect(flattenList(list, new Set(['c'])).map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('絞り込みと検索語に合うかを判定する', () => {
    const item = word('Serene', { meanings: [{ meaning: '穏やかな', partOfSpeech: null }] })
    expect(matchesList(item, { filter: 'all', q: 'sere' })).toBe(true)
    expect(matchesList(item, { filter: 'all', q: '穏やか' })).toBe(true)
    expect(matchesList(item, { filter: 'all', q: '激しい' })).toBe(false)
    expect(matchesList(item, { filter: 'mastered', q: '' })).toBe(false)
  })
})
