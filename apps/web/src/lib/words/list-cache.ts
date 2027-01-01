import type { WordListFilter, WordListItem, WordListResponse } from '@hudeato/schema'

// 続きを読む一覧（useInfiniteQuery）のキャッシュを書き換える純粋な関数。
// 何も変わらないときは同じ参照を返し、画面を描き直さない。

export interface WordListData {
  pages: WordListResponse[]
  pageParams: unknown[]
}

export interface WordListParams {
  filter: WordListFilter
  q: string
}

const normalize = (text: string) => text.normalize('NFC').toLowerCase()

/** この絞り込みと検索語の一覧に出る言葉か（サーバーの条件と同じ向き） */
export function matchesList(item: WordListItem, { filter, q }: WordListParams): boolean {
  if (filter === 'mastered' && !item.isMastered) return false
  if (filter === 'unmastered' && item.isMastered) return false
  const query = normalize(q.trim())
  if (!query) return true
  return [item.text, ...item.meanings.map((meaning) => meaning.meaning)].some((value) =>
    normalize(value).includes(query),
  )
}

export function findListItem(data: WordListData | undefined, wordId: string): WordListItem | undefined {
  for (const page of data?.pages ?? []) {
    const found = page.items.find((item) => item.id === wordId)
    if (found) return found
  }
}

const mapItems = (
  data: WordListData,
  map: (items: WordListItem[]) => WordListItem[],
): WordListData => {
  let changed = false
  const pages = data.pages.map((page) => {
    const items = map(page.items)
    if (items === page.items) return page
    changed = true
    return { ...page, items }
  })
  return changed ? { ...data, pages } : data
}

/** 新しい言葉を先頭に足す。同じ id があれば差し替える */
export function insertListItem(data: WordListData, item: WordListItem): WordListData {
  if (findListItem(data, item.id)) return updateListItem(data, item.id, () => item)
  const [first, ...rest] = data.pages
  if (!first) return data
  return { ...data, pages: [{ ...first, items: [item, ...first.items] }, ...rest] }
}

export function updateListItem(
  data: WordListData,
  wordId: string,
  update: (item: WordListItem) => WordListItem,
): WordListData {
  return mapItems(data, (items) => {
    const index = items.findIndex((item) => item.id === wordId)
    if (index < 0) return items
    const next = update(items[index])
    return next === items[index] ? items : items.map((item, i) => (i === index ? next : item))
  })
}

export function removeListItem(data: WordListData, wordId: string): WordListData {
  return mapItems(data, (items) =>
    items.some((item) => item.id === wordId) ? items.filter((item) => item.id !== wordId) : items,
  )
}

/** 全ページを1本の配列にする。ページの境目で重なった言葉は1回だけにする */
export function flattenList(data: WordListData | undefined, hidden: ReadonlySet<string>): WordListItem[] {
  const seen = new Set<string>()
  const items: WordListItem[] = []
  for (const page of data?.pages ?? []) {
    for (const item of page.items) {
      if (seen.has(item.id) || hidden.has(item.id)) continue
      seen.add(item.id)
      items.push(item)
    }
  }
  return items
}
