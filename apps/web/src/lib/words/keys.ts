import type { WordListFilter } from '@hudeato/schema'

// 言葉まわりのクエリキー。bySet で始まるキーは、そのセットの一覧すべてをまとめて指す
export const wordKeys = {
  all: ['words'] as const,
  /** そのセットの一覧（絞り込み・検索語ごと）・軽い一覧・検索結果の親 */
  bySet: (wordSetId: string) => ['words', 'set', wordSetId] as const,
  lists: (wordSetId: string) => ['words', 'set', wordSetId, 'list'] as const,
  list: (wordSetId: string, filter: WordListFilter, q: string) =>
    ['words', 'set', wordSetId, 'list', { filter, q }] as const,
  texts: (wordSetId: string) => ['words', 'set', wordSetId, 'texts'] as const,
  search: (wordSetId: string, q: string) => ['words', 'set', wordSetId, 'search', q] as const,
  /** 言葉の詳細すべて */
  details: ['words', 'detail'] as const,
  single: (wordId: string) => ['words', 'detail', wordId] as const,
  dashboard: (wordSetId: string) => ['dashboard', wordSetId] as const,
}

export const wordSetKeys = {
  all: ['wordSets'] as const,
}
