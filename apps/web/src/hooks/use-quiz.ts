import type {
	QuizExplainResponse,
	QuizSessionDetail,
	QuizSessionSummary,
} from "@hudeato/schema";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { client } from "~/lib/api-client";
import { readJson } from "~/lib/api-error";
import { OFFLINE_AWARE } from "~/lib/study/query-options";

const CACHE_STALE_TIME = 5 * 60 * 1000;
// 学習ページの履歴は直近のぶんだけ見せる
const HISTORY_LIST_LIMIT = 10;

// クイズのクエリキー（use-words.ts の流儀に合わせたファクトリ）
export const quizKeys = {
	all: ["quiz"] as const,
	explain: (wordSetId: string, wordId: string) =>
		["quiz", "explain", wordSetId, wordId] as const,
	sessions: (wordSetId: string) => ["quiz", "sessions", wordSetId] as const,
	sessionDetail: (wordSetId: string, sessionId: string) =>
		["quiz", "sessions", wordSetId, sessionId] as const,
};

export const quizExplainQuery = (wordSetId: string, wordId: string) => ({
	queryKey: quizKeys.explain(wordSetId, wordId),
	queryFn: async () =>
		readJson<QuizExplainResponse>(
			await client.api.v1.quiz[":setId"][":wordId"].explain.$get({
				param: { setId: wordSetId, wordId },
			}),
		),
	// 直した内容がすぐ見えるよう、開くたびに取り直す（その間は前の内容を出す）
	staleTime: 0,
});

// 言葉の全部の欄。解説と、その場で直すときに使う
export const useQuizExplanation = (
	wordSetId: string,
	wordId: string,
	enabled: boolean,
) =>
	useQuery({
		...quizExplainQuery(wordSetId, wordId),
		enabled: enabled && !!wordSetId && !!wordId,
		...OFFLINE_AWARE,
	});

// 直した言葉の解説と、（sessionsをprefixに持つ）履歴詳細を取り直す
export const useInvalidateQuizAfterWordEdit = (wordSetId: string) => {
	const queryClient = useQueryClient();
	return (wordId: string) => {
		queryClient.invalidateQueries({ queryKey: quizKeys.explain(wordSetId, wordId) });
		queryClient.invalidateQueries({ queryKey: quizKeys.sessions(wordSetId) });
	};
};

// 直近の結果の一覧（サマリのみ）
export const useQuizSessions = (wordSetId: string) =>
	useQuery({
		queryKey: quizKeys.sessions(wordSetId),
		queryFn: async () =>
			readJson<QuizSessionSummary[]>(
				await client.api.v1.quiz[":setId"].sessions.$get({
					param: { setId: wordSetId },
					query: { limit: HISTORY_LIST_LIMIT },
				}),
			),
		enabled: !!wordSetId,
		staleTime: CACHE_STALE_TIME,
		...OFFLINE_AWARE,
	});

// 過去の結果の中身
export const useQuizSessionDetail = (wordSetId: string, sessionId: string) =>
	useQuery({
		queryKey: quizKeys.sessionDetail(wordSetId, sessionId),
		queryFn: async () =>
			readJson<QuizSessionDetail>(
				await client.api.v1.quiz[":setId"].sessions[":sessionId"].$get({
					param: { setId: wordSetId, sessionId },
				}),
			),
		enabled: !!wordSetId && !!sessionId,
		staleTime: CACHE_STALE_TIME,
		...OFFLINE_AWARE,
	});
