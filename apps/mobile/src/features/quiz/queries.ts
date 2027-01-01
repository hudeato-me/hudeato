import type {
  QuizAnswerRequest,
  QuizDirection,
  QuizScope,
  QuizSessionCreateRequest,
} from '@hudeato/schema'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferResponseType } from 'hono/client'
import { client, parseResponse } from '~/lib/api-client'
import { FAIL_FAST } from '~/lib/fail-fast'

const HISTORY_LIMIT = 10

export const quizKeys = {
  sessions: (setId: string) => ['quiz', 'sessions', setId] as const,
  session: (setId: string, sessionId: string) => ['quiz', 'sessions', setId, sessionId] as const,
}

const sessionsRoute = client.api.v1.quiz[':setId'].sessions
export type QuizSessionSummary = InferResponseType<typeof sessionsRoute.$get, 200>[number]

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
      ),
  })
}

const ANSWER_RETRIES = 3

// 回答の記録。画面は待たせず、通信が不安定でも少し間を空けて送り直す
export async function sendAnswer(setId: string, answer: QuizAnswerRequest) {
  for (let attempt = 0; ; attempt++) {
    try {
      await parseResponse(
        client.api.v1.quiz[':setId'].answer.$post({ param: { setId }, json: answer }),
      )
      return
    } catch (error) {
      if (attempt >= ANSWER_RETRIES) throw error
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt))
    }
  }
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

export function useSaveQuizSession(setId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (json: QuizSessionCreateRequest) =>
      parseResponse(sessionsRoute.$post({ param: { setId }, json })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: quizKeys.sessions(setId) }),
  })
}
