import { useSyncExternalStore } from 'react'
import type { QuizDirection, QuizScope, QuizTimeLimit, StudyScope } from '@hudeato/schema'

// 学習の前回の設定。端末に残し、次はそのまま始められるようにする

export interface QuizSettings {
    scope: QuizScope
    direction: QuizDirection
    count: number
    timeLimit: QuizTimeLimit
}

export interface CardSettings {
    scope: StudyScope
    direction: QuizDirection
}

export interface StudySettings {
    quiz: QuizSettings
    cards: CardSettings
}

/** 4択を作るのに必要な言葉の数 */
export const QUIZ_MIN_WORDS = 4

/**
 * 「今日の復習」から始めるときの出題範囲。復習の日が来た言葉は答えたことのある言葉なので、
 * 設定で範囲を絞っていても、すべてから出す（復習の日が来た順に先頭へ並ぶ）
 */
export const reviewQuizSettings = (quiz: QuizSettings): QuizSettings => ({ ...quiz, scope: 'all' })

const STORAGE_KEY = 'hudeato:study-settings'

export const DEFAULT_STUDY_SETTINGS: StudySettings = {
    quiz: { scope: 'all', direction: 'wordToMeaning', count: 10, timeLimit: 20 },
    cards: { scope: 'all', direction: 'wordToMeaning' },
}

const oneOf = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(value as T) ? (value as T) : fallback

/** 保存された値を読む。壊れた項目や古い形は既定に置き換える */
export function parseStudySettings(raw: string | null): StudySettings {
    let stored: { quiz?: Record<string, unknown>; cards?: Record<string, unknown> } = {}
    try {
        stored = raw ? (JSON.parse(raw) ?? {}) : {}
    } catch {
        stored = {}
    }
    const { quiz, cards } = DEFAULT_STUDY_SETTINGS
    const directions = ['wordToMeaning', 'meaningToWord'] as const
    return {
        quiz: {
            scope: oneOf(stored.quiz?.scope, ['all', 'unanswered'] as const, quiz.scope),
            direction: oneOf(stored.quiz?.direction, directions, quiz.direction),
            count: oneOf(stored.quiz?.count, [5, 10, 20], quiz.count),
            timeLimit: oneOf(stored.quiz?.timeLimit, [10, 20, 30] as const, quiz.timeLimit),
        },
        cards: {
            scope: oneOf(stored.cards?.scope, ['all', 'unmastered'] as const, cards.scope),
            direction: oneOf(stored.cards?.direction, directions, cards.direction),
        },
    }
}

const readStorage = () => {
    try {
        return window.localStorage.getItem(STORAGE_KEY)
    } catch {
        return null
    }
}

let current: StudySettings | null = null
const listeners = new Set<() => void>()

export function studySettings(): StudySettings {
    if (typeof window === 'undefined') return DEFAULT_STUDY_SETTINGS
    current ??= parseStudySettings(readStorage())
    return current
}

export function updateStudySettings<K extends keyof StudySettings>(key: K, patch: Partial<StudySettings[K]>) {
    current = { ...studySettings(), [key]: { ...studySettings()[key], ...patch } }
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
    } catch {
        // 保存できなくても、開いている間は選んだ設定を使う
    }
    listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}

export const useStudySettings = () =>
    useSyncExternalStore(subscribe, studySettings, () => DEFAULT_STUDY_SETTINGS)
