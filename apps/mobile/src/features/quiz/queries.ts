import type { QuizDirection, QuizQuestion, QuizScope } from '@hudeato/schema'
import { useMutation, useQuery } from '@tanstack/react-query'
import type { InferResponseType } from 'hono/client'
import { meaningText } from '~/features/words/meaning-text'
import { client, parseResponse } from '~/lib/api-client'
import { FAIL_FAST } from '~/lib/fail-fast'

const HISTORY_LIMIT = 10

export const quizKeys = {
  sessions: (setId: string) => ['quiz', 'sessions', setId] as const,
  session: (setId: string, sessionId: string) => ['quiz', 'sessions', setId, sessionId] as const,
}

const sessionsRoute = client.api.v1.quiz[':setId'].sessions
export type QuizSessionSummary = InferResponseType<typeof sessionsRoute.$get, 200>[number]

// 意味が空の言葉は問わず、誤りの選択肢に混ざった分はほかの問題の答えに差し替える
function withoutEmptyMeanings(questions: QuizQuestion[]) {
  const isEmpty = (text: string) => !meaningText(text)
  const usable = questions.filter(
    (question) => !isEmpty(question.prompt) && !isEmpty(question.choices[question.correctIndex]!),
  )
  return usable.map((question) => {
    const choices = [...question.choices]
    const choiceOrigins = [...question.choiceOrigins]
    choices.forEach((choice, index) => {
      if (!isEmpty(choice)) return
      const other = usable.find((item) => !choices.includes(item.choices[item.correctIndex]!))
      if (!other) return
      choices[index] = other.choices[other.correctIndex]!
      choiceOrigins[index] = other.choiceOrigins[other.correctIndex]!
    })
    return { ...question, choices, choiceOrigins }
  })
}

export function useGenerateQuiz() {
  return useMutation({
    networkMode: 'always',
    mutationFn: ({
      setId,
      scope,
      direction,
      count,
    }: {
      setId: string
      scope: QuizScope
      direction: QuizDirection
      count: number
    }) =>
      parseResponse(
        client.api.v1.quiz[':setId'].$get({
          param: { setId },
          query: { scope, direction, count },
        }),
      ).then((quiz) => ({ ...quiz, questions: withoutEmptyMeanings(quiz.questions) })),
  })
}

export function useQuizSessions(setId: string) {
  return useQuery({
    ...FAIL_FAST,
    queryKey: quizKeys.sessions(setId),
    queryFn: () =>
      parseResponse(
        sessionsRoute.$get({ param: { setId }, query: { limit: HISTORY_LIMIT } }),
      ),
    // 保存した控えは古いことがある（直前の結果や、ほかの端末で解いた分）ので、開くたびに取り直す
    refetchOnMount: 'always',
  })
}

export function useQuizSession(setId: string, sessionId: string | null) {
  return useQuery({
    ...FAIL_FAST,
    queryKey: quizKeys.session(setId, sessionId ?? ''),
    queryFn: () =>
      parseResponse(
        client.api.v1.quiz[':setId'].sessions[':sessionId'].$get({
          param: { setId, sessionId: sessionId! },
        }),
      ),
    enabled: sessionId !== null,
    // 終わったクイズの中身は変わらない
    staleTime: Infinity,
  })
}
