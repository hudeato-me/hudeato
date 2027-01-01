import type { WordMeaningInput, WordMutationRequest } from '@hudeato/schema'
import type { WordWithDetails } from '~/types'

// 詳細でその場で直した内容を、画面の外で持って保存する。
// 直した内容は「変更」の列として持ち、保存のたびに最新の言葉へ当て直して送る。
// AI が裏で書き足した欄を、古い画面の内容で消さないためと、失敗しても失わないため。
// 変更は何度当てても同じ結果になるように作る

type DetailMeaning = WordWithDetails['meanings'][number]

export type DraftMeaning = Required<
  Pick<WordMeaningInput, 'id' | 'slot' | 'meaning'>
> & {
  [Field in 'partOfSpeech' | 'phonetic' | 'example' | 'collocation' | 'synonym' | 'etymology' | 'source']:
    | string
    | null
}

export interface WordDraft {
  text: string
  locationLabel: string | null
  imageKey: string | null
  meanings: DraftMeaning[]
}

export type WordChange = (draft: WordDraft) => WordDraft

/** 1つの言葉に持てる意味の数 */
export const MAX_SENSES = 5

const toDraftMeaning = (meaning: DetailMeaning): DraftMeaning => ({
  id: meaning.id,
  slot: meaning.slot,
  meaning: meaning.meaning,
  partOfSpeech: meaning.partOfSpeech,
  phonetic: meaning.phonetic,
  example: meaning.example,
  collocation: meaning.collocation,
  synonym: meaning.synonym,
  etymology: meaning.etymology,
  source: meaning.source,
})

export const toDraft = (word: WordWithDetails): WordDraft => ({
  text: word.text,
  locationLabel: word.locationLabel,
  imageKey: word.imageKey,
  meanings: word.meanings.map(toDraftMeaning),
})

export const emptyMeaning = (id: string, slot: number): DraftMeaning => ({
  id,
  slot,
  meaning: '',
  partOfSpeech: null,
  phonetic: null,
  example: null,
  collocation: null,
  synonym: null,
  etymology: null,
  source: null,
})

export const nextSlot = (meanings: ReadonlyArray<{ slot: number }>) => {
  for (let slot = 1; slot <= MAX_SENSES; slot++) {
    if (!meanings.some((meaning) => meaning.slot === slot)) return slot
  }
  return null
}

/** 意味の1項目を直す。意味がまだ無ければ作る */
export const setMeaningField =
  (id: string, field: keyof Omit<DraftMeaning, 'id' | 'slot'>, value: string): WordChange =>
  (draft) => {
    const next = field === 'meaning' ? value : value || null
    if (draft.meanings.some((meaning) => meaning.id === id)) {
      return {
        ...draft,
        meanings: draft.meanings.map((meaning) =>
          meaning.id === id ? { ...meaning, [field]: next } : meaning,
        ),
      }
    }
    const slot = nextSlot(draft.meanings)
    if (slot === null) return draft
    return { ...draft, meanings: [...draft.meanings, { ...emptyMeaning(id, slot), [field]: next }] }
  }

export const removeMeaning =
  (id: string): WordChange =>
  (draft) => ({ ...draft, meanings: draft.meanings.filter((meaning) => meaning.id !== id) })

export const setWordField =
  <Key extends 'text' | 'locationLabel' | 'imageKey'>(key: Key, value: WordDraft[Key]): WordChange =>
  (draft) => ({ ...draft, [key]: value })

const applyChanges = (word: WordWithDetails, changes: readonly WordChange[]) =>
  changes.reduce((draft, change) => change(draft), toDraft(word))

/** 直した内容を、画面で見せる形に重ねる */
export function withChanges(word: WordWithDetails, changes: readonly WordChange[]): WordWithDetails {
  if (changes.length === 0) return word
  return applyDraft(word, applyChanges(word, changes))
}

function applyDraft(word: WordWithDetails, draft: WordDraft): WordWithDetails {
  const existing = new Map(word.meanings.map((meaning) => [meaning.id, meaning]))
  return {
    ...word,
    text: draft.text,
    locationLabel: draft.locationLabel,
    imageKey: draft.imageKey,
    meanings: draft.meanings.map((meaning) => ({
      isRemembered: false,
      createdAt: word.createdAt,
      updatedAt: word.updatedAt,
      ...existing.get(meaning.id),
      ...meaning,
    })) as DetailMeaning[],
  }
}

/** 意味がまだ無い・空の言葉は、空欄を認める指定で送る（この経路では AI は動かない） */
export const toPayload = (draft: WordDraft): WordMutationRequest => ({
  text: draft.text,
  locationLabel: draft.locationLabel,
  imageKey: draft.imageKey,
  meanings: draft.meanings,
  autoComplete: draft.meanings.length === 0 || draft.meanings.some((m) => !m.meaning.trim()),
})

export interface EditApi {
  load(setId: string, wordId: string): Promise<WordWithDetails>
  save(setId: string, wordId: string, body: WordMutationRequest): Promise<void>
  /** 保存できた姿を、画面のキャッシュへ反映する */
  saved(setId: string, word: WordWithDetails): void | Promise<void>
}

export interface EditState {
  /** まだ保存できていない変更 */
  changes: readonly WordChange[]
  status: 'saving' | 'saved' | 'error'
}

export function createEditStore(api: EditApi) {
  const states = new Map<string, EditState>()
  const setIds = new Map<string, string>()
  const running = new Map<string, Promise<void>>()
  const listeners = new Set<() => void>()

  const put = (wordId: string, state: EditState) => {
    states.set(wordId, state)
    listeners.forEach((listener) => listener())
  }

  const run = async (wordId: string) => {
    const setId = setIds.get(wordId)!
    while (states.get(wordId)?.changes.length) {
      const sending = states.get(wordId)!.changes
      put(wordId, { changes: sending, status: 'saving' })
      try {
        const latest = await api.load(setId, wordId)
        const draft = applyChanges(latest, sending)
        await api.save(setId, wordId, toPayload(draft))
        await api.saved(setId, applyDraft(latest, draft))
      } catch {
        const current = states.get(wordId)
        if (current) put(wordId, { changes: current.changes, status: 'error' })
        return
      }
      const current = states.get(wordId)
      // 捨てられていたら終わり
      if (!current) return
      const rest = current.changes.slice(sending.length)
      put(wordId, { changes: rest, status: rest.length ? 'saving' : 'saved' })
    }
  }

  const flush = (wordId: string) => {
    if (running.has(wordId)) return running.get(wordId)!
    const task = run(wordId).finally(() => running.delete(wordId))
    running.set(wordId, task)
    return task
  }

  return {
    edit(setId: string, wordId: string, change: WordChange) {
      setIds.set(wordId, setId)
      const changes = [...(states.get(wordId)?.changes ?? []), change]
      put(wordId, { changes, status: 'saving' })
      void flush(wordId)
    },
    retry(wordId: string) {
      const state = states.get(wordId)
      if (!state?.changes.length) return
      put(wordId, { ...state, status: 'saving' })
      void flush(wordId)
    },
    /** 保存の途中なら、終わるまで待つ */
    settled: (wordId: string) => running.get(wordId) ?? Promise.resolve(),
    get: (wordId: string) => states.get(wordId),
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    reset() {
      states.clear()
      setIds.clear()
      listeners.forEach((listener) => listener())
    },
  }
}

export type EditStore = ReturnType<typeof createEditStore>
