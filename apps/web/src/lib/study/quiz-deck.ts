import type { QuizResponse } from '@hudeato/schema'
import { client } from '~/lib/api-client'
import { readJson } from '~/lib/api-error'
import type { QuizSettings } from './settings'

// 次の問題をあらかじめ用意しておく。始めた瞬間に出せるようにするための置き場で、
// 使ったら捨て、回答を記録したら（出題順が変わるので）捨てる

const FRESH_MS = 2 * 60 * 1000

const decks = new Map<string, { promise: Promise<QuizResponse>; at: number }>()

const deckKey = (setId: string, { scope, direction, count }: QuizSettings) =>
    [setId, scope, direction, count].join(':')

const fetchDeck = async (setId: string, { scope, direction, count }: QuizSettings) =>
    readJson<QuizResponse>(
        await client.api.v1.quiz[':setId'].$get({ param: { setId }, query: { scope, direction, count } }),
    )

/** ready は、直前の回答が届くのを待つためのもの */
export function prepareQuizDeck(
    setId: string,
    settings: QuizSettings,
    ready: () => Promise<void> = () => Promise.resolve(),
): Promise<QuizResponse> {
    const key = deckKey(setId, settings)
    const existing = decks.get(key)
    if (existing && Date.now() - existing.at < FRESH_MS) return existing.promise
    const promise = ready().then(() => fetchDeck(setId, settings))
    const entry = { promise, at: Date.now() }
    decks.set(key, entry)
    promise.catch(() => {
        if (decks.get(key) === entry) decks.delete(key)
    })
    return promise
}

export function takeQuizDeck(setId: string, settings: QuizSettings, ready?: () => Promise<void>) {
    const promise = prepareQuizDeck(setId, settings, ready)
    decks.delete(deckKey(setId, settings))
    return promise
}

export const dropQuizDecks = () => decks.clear()
