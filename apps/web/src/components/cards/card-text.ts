import type { Card, QuizDirection } from '@hudeato/schema'

export type CardSide = 'front' | 'back'

/** その面に言葉そのものを出すか */
export const isWordSide = (direction: QuizDirection, side: CardSide) =>
    (direction === 'wordToMeaning') === (side === 'front')

// 意味が複数ある場合は全て並べる（登録済みの語義をカードで取りこぼさないため）
export const sideTexts = (card: Card, direction: QuizDirection, side: CardSide): string[] =>
    isWordSide(direction, side) ? [card.text] : card.meanings.map((meaning) => meaning.meaning)

/** 読み上げる文。複数意味のときは先頭だけ（全部読むと長すぎる） */
export const speechText = (card: Card, direction: QuizDirection, side: CardSide) =>
    sideTexts(card, direction, side)[0] ?? ''
