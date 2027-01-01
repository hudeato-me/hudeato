import type { QuizQuestion } from '@hudeato/schema'
import { describe, expect, it } from 'vitest'
import { applyEditToQuestions, questionsToRetry } from './quiz-session'

const origin = (id: string, counterpart: string) => ({ wordId: id, meaningId: `${id}-1`, counterpart })

const question = (id: string): QuizQuestion => ({
    wordId: id,
    meaningId: `${id}-1`,
    prompt: id,
    choices: [`${id}の意味`, 'aの意味', 'bの意味', 'cの意味'],
    correctIndex: 0,
    choiceOrigins: [origin(id, id), origin('a', 'a'), origin('b', 'b'), origin('c', 'c')],
})

const item = (id: string, correct: boolean) => ({
    wordId: id,
    meaningId: `${id}-1`,
    prompt: id,
    selectedText: null,
    correctText: `${id}の意味`,
    correct,
})

describe('questionsToRetry', () => {
    it('間違えた問題だけを返し、正解の位置と選択肢の組を保って並べ替える', () => {
        const questions = [question('x'), question('y')]
        const [retry, ...rest] = questionsToRetry(questions, [item('x', true), item('y', false)], () => 0)
        expect(rest).toEqual([])
        expect(retry.wordId).toBe('y')
        expect(retry.choices).not.toEqual(questions[1].choices)
        expect(retry.choices[retry.correctIndex]).toBe('yの意味')
        retry.choices.forEach((choice, index) => {
            expect(choice).toBe(`${retry.choiceOrigins[index].counterpart}の意味`)
        })
    })
})

describe('applyEditToQuestions', () => {
    const edit = { wordId: 'a', meaningId: 'a-1', text: 'A', meaning: '直した意味' }

    it('言葉→意味では、その言葉の選択肢と問題文を直す', () => {
        const [own, other] = applyEditToQuestions([question('a'), question('x')], edit, 'wordToMeaning')
        expect(own.prompt).toBe('A')
        expect(other.prompt).toBe('x')
        expect(other.choices[1]).toBe('直した意味')
        expect(other.choiceOrigins[1].counterpart).toBe('A')
    })

    it('意味→言葉では、選択肢の言葉と添え書きの意味を直す', () => {
        const [result] = applyEditToQuestions([question('x')], edit, 'meaningToWord')
        expect(result.choices[1]).toBe('A')
        expect(result.choiceOrigins[1].counterpart).toBe('直した意味')
        expect(result.prompt).toBe('x')
    })
})
