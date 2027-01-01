import {
	CompletionStreamEventSchema,
	LimitExceededErrorSchema,
	WordListResponseSchema,
	WordLookupResponseSchema,
	WordMeaningDetailSchema,
	CompletionStatusSchema,
	type CompletionStreamEvent,
	type LimitKind,
	type WordListItem,
	type WordLookupResponse,
	type WordMutationRequest,
} from "@hudeato/schema";
import { parseSSE } from "@hudeato/shared";
import { z } from "zod";
import type { SlipSet } from "../lib/state";

export type ApiErrorKind =
	| "unauthorized"
	| "forbidden"
	| "offline"
	| "rateLimited"
	| "limit"
	| "notFound"
	| "server";

export class ApiError extends Error {
	constructor(
		readonly kind: ApiErrorKind,
		readonly limit: { kind: LimitKind; max: number } | null = null,
	) {
		super(kind);
		this.name = "ApiError";
	}
}

// 応答のうち、拡張機能が使う項目だけを確かめる
const SetListSchema = z.array(z.object({ id: z.string(), name: z.string() }));
const WordDetailResponseSchema = z.object({
	data: z.object({
		completionStatus: CompletionStatusSchema,
		meanings: z.array(
			WordMeaningDetailSchema.partial().required({ meaning: true }),
		),
	}),
});
const WordCreatedResponseSchema = z.object({
	data: z.object({ id: z.string(), completionStatus: CompletionStatusSchema }),
});

export type WordDetail = z.infer<typeof WordDetailResponseSchema>["data"];

const errorFrom = async (response: Response): Promise<ApiError> => {
	switch (response.status) {
		case 401:
			return new ApiError("unauthorized");
		case 403:
			return new ApiError("forbidden");
		case 404:
			return new ApiError("notFound");
		case 429:
			return new ApiError("rateLimited");
		case 402: {
			const body = LimitExceededErrorSchema.safeParse(
				await response.json().catch(() => null),
			);
			return new ApiError(
				"limit",
				body.success ? { kind: body.data.limit, max: body.data.max } : null,
			);
		}
		default:
			return new ApiError("server");
	}
};

export const createApiClient = ({
	origin,
	fetch: fetchImpl = (...args: Parameters<typeof fetch>) => fetch(...args),
}: {
	origin: string;
	fetch?: typeof fetch;
}) => {
	const request = async (
		path: string,
		init: RequestInit = {},
	): Promise<Response> => {
		let response: Response;
		try {
			response = await fetchImpl(`${origin}/api/v1${path}`, {
				...init,
				// web のログインをそのまま使う
				credentials: "include",
			});
		} catch (error) {
			if (init.signal?.aborted) throw error;
			throw new ApiError("offline");
		}
		if (!response.ok) throw await errorFrom(response);
		return response;
	};

	const json = async <T>(
		schema: z.ZodType<T, z.ZodTypeDef, unknown>,
		path: string,
		init?: RequestInit,
	): Promise<T> => {
		const response = await request(path, init);
		const body = schema.safeParse(await response.json().catch(() => null));
		if (!body.success) throw new ApiError("server");
		return body.data;
	};

	const words = (setId: string) => `/sets/${encodeURIComponent(setId)}/words`;
	const oneWord = (setId: string, wordId: string) =>
		`${words(setId)}/${encodeURIComponent(wordId)}`;

	// 補完の進み具合を順に返す。SSE を返さないサーバーなら、保存できたことだけを返す。
	async function* completionEvents(
		path: string,
		body: unknown,
		signal?: AbortSignal,
	): AsyncGenerator<CompletionStreamEvent> {
		const response = await request(path, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Accept: "text/event-stream",
			},
			body: JSON.stringify(body),
			signal,
		});
		const isStream = response.headers
			.get("content-type")
			?.includes("text/event-stream");
		if (!isStream || !response.body) {
			const created = WordCreatedResponseSchema.safeParse(
				await response.json().catch(() => null),
			);
			if (!created.success) throw new ApiError("server");
			const { id, completionStatus } = created.data.data;
			yield { type: "created", wordId: id, completionStatus };
			return;
		}
		for await (const data of parseSSE(response.body)) {
			const event = CompletionStreamEventSchema.safeParse(data);
			if (event.success) yield event.data;
		}
	}

	return {
		listSets: async (): Promise<SlipSet[]> =>
			json(SetListSchema, "/sets"),
		lookup: async (
			setId: string,
			text: string,
		): Promise<WordLookupResponse> =>
			json(
				WordLookupResponseSchema,
				`${words(setId)}/lookup?${new URLSearchParams({ text })}`,
			),
		getWord: async (setId: string, wordId: string): Promise<WordDetail> =>
			(await json(WordDetailResponseSchema, oneWord(setId, wordId))).data,
		recentWords: async (
			setId: string,
			limit: number,
		): Promise<WordListItem[]> =>
			(
				await json(
					WordListResponseSchema,
					`${words(setId)}?${new URLSearchParams({ limit: String(limit) })}`,
				)
			).items,
		createWord: (
			setId: string,
			body: WordMutationRequest,
			signal?: AbortSignal,
		) => completionEvents(words(setId), body, signal),
		completeWord: (setId: string, wordId: string, signal?: AbortSignal) =>
			completionEvents(`${oneWord(setId, wordId)}/complete`, {}, signal),
		deleteWord: async (setId: string, wordId: string): Promise<void> => {
			await request(oneWord(setId, wordId), { method: "DELETE" });
		},
	};
};

export type ApiClient = ReturnType<typeof createApiClient>;
