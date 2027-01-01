// この端末の好み（触覚・音・学習の始め方）。人ではなく端末に結びつくので、
// ログアウトしても残す（言葉などのユーザーデータは入れない）。
import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  QuizDirectionSchema,
  QuizScopeSchema,
  QuizTimeLimitSchema,
  StudyScopeSchema,
  type QuizDirection,
  type QuizScope,
  type QuizTimeLimit,
  type StudyScope,
} from '@hudeato/schema'
import { useCallback, useSyncExternalStore } from 'react'

const STORAGE_KEY = 'hudeato:preferences'

export const QUIZ_COUNTS = [5, 10, 20] as const
export type QuizCount = (typeof QUIZ_COUNTS)[number]

export type Preferences = {
  haptics: boolean
  /** 発音の自動再生と正誤の効果音 */
  sound: boolean
  quiz: { scope: QuizScope; direction: QuizDirection; count: QuizCount; timeLimit: QuizTimeLimit }
  cards: { scope: StudyScope; direction: QuizDirection }
}

const DEFAULTS: Preferences = {
  haptics: true,
  sound: true,
  quiz: { scope: 'all', direction: 'wordToMeaning', count: 10, timeLimit: 20 },
  cards: { scope: 'all', direction: 'wordToMeaning' },
}

// 保存した値は、読めるものだけを引き継ぐ（形が変わっても壊れないように）
const restore = (raw: unknown): Preferences => {
  const value = (raw ?? {}) as Partial<Record<keyof Preferences, unknown>>
  const quiz = (value.quiz ?? {}) as Record<string, unknown>
  const cards = (value.cards ?? {}) as Record<string, unknown>
  const bool = (input: unknown, fallback: boolean) =>
    typeof input === 'boolean' ? input : fallback
  return {
    haptics: bool(value.haptics, DEFAULTS.haptics),
    sound: bool(value.sound, DEFAULTS.sound),
    quiz: {
      scope: QuizScopeSchema.catch(DEFAULTS.quiz.scope).parse(quiz.scope),
      direction: QuizDirectionSchema.catch(DEFAULTS.quiz.direction).parse(quiz.direction),
      count: QUIZ_COUNTS.find((count) => count === quiz.count) ?? DEFAULTS.quiz.count,
      timeLimit: QuizTimeLimitSchema.catch(DEFAULTS.quiz.timeLimit).parse(quiz.timeLimit),
    },
    cards: {
      scope: StudyScopeSchema.catch(DEFAULTS.cards.scope).parse(cards.scope),
      direction: QuizDirectionSchema.catch(DEFAULTS.cards.direction).parse(cards.direction),
    },
  }
}

let current = DEFAULTS
const listeners = new Set<() => void>()

const publish = (next: Preferences) => {
  current = next
  for (const listener of listeners) listener()
}

// 読み込む前に変えられた値を、保存分で上書きしない
let isTouched = false
void AsyncStorage.getItem(STORAGE_KEY)
  .then((stored) => {
    if (stored && !isTouched) publish(restore(JSON.parse(stored)))
  })
  .catch(() => {})

export const getPreferences = () => current

export function updatePreferences(patch: Partial<Preferences>) {
  isTouched = true
  publish({ ...current, ...patch })
  void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(current)).catch(() => {})
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function usePreferences() {
  const preferences = useSyncExternalStore(subscribe, getPreferences, getPreferences)
  const toggleSound = useCallback(() => updatePreferences({ sound: !current.sound }), [])
  return { preferences, updatePreferences, toggleSound }
}
