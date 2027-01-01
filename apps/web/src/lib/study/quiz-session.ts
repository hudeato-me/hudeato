import type { QuizDirection, QuizQuestion, QuizSessionItem } from '@hudeato/schema'

export interface WordEditLike {
    wordId: string
    meaningId: string
    text: string
    meaning: string
}

const isSameMeaning = (a: { wordId: string; meaningId: string }, b: { wordId: string; meaningId: string }) =>
    a.wordId === b.wordId && a.meaningId === b.meaningId

const shuffled = <T>(items: T[], random: () => number): T[] => {
    const result = [...items]
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        ;[result[i], result[j]] = [result[j], result[i]]
    }
    return result
}

/** 間違えた問題だけを、選択肢を並べ替えて出し直す */
export function questionsToRetry(
    questions: QuizQuestion[],
    items: QuizSessionItem[],
    random: () => number = Math.random,
): QuizQuestion[] {
    const missed = items.filter((item) => !item.correct)
    return questions
        .filter((question) => missed.some((item) => isSameMeaning(item, question)))
        .map((question) => {
            const order = shuffled([0, 1, 2, 3], random)
            return {
                ...question,
                choices: order.map((index) => question.choices[index]),
                choiceOrigins: order.map((index) => question.choiceOrigins[index]),
                correctIndex: order.indexOf(question.correctIndex),
            }
        })
}

/** 途中で直した言葉と意味を、出題中の問題にも反映する */
export function applyEditToQuestions(
    questions: QuizQuestion[],
    edit: WordEditLike,
    direction: QuizDirection,
): QuizQuestion[] {
    const isWordPrompt = direction === 'wordToMeaning'
    return questions.map((question) => {
        let prompt = question.prompt
        if (isWordPrompt && question.wordId === edit.wordId) prompt = edit.text
        if (!isWordPrompt && isSameMeaning(question, edit)) prompt = edit.meaning

        const choices = [...question.choices]
        const choiceOrigins = question.choiceOrigins.map((origin, index) => {
            if (origin.wordId !== edit.wordId) return origin
            const isEditedMeaning = origin.meaningId === edit.meaningId
            if (isWordPrompt) {
                if (isEditedMeaning) choices[index] = edit.meaning
                return { ...origin, counterpart: edit.text }
            }
            choices[index] = edit.text
            return isEditedMeaning ? { ...origin, counterpart: edit.meaning } : origin
        })
        return { ...question, prompt, choices, choiceOrigins }
    })
}
