import { parseSSE } from "@hudeato/shared";
import { EMBEDDING_DIM } from "../../db/word-schema";
import {
	MEANING_INSTRUCTIONS,
	MEANING_JSON_SCHEMA,
	buildMeaningPrompt,
	type MeaningGenerator,
} from "./generator";
import { withRetry, type RetryOptions } from "./retry";

// ===========================================================================
// Workers AI 連携モジュール
// 単語の意味を構造化出力(JSON)でストリーミング生成し、埋め込みベクトルを生成する。
// 依存(AIバインディング)は引数で受け取り、シングルトンを作らない。
// テストでは AiClient を差し替える（バインディング注入なので vi.mock 不要）。
// ===========================================================================

// 意味生成のモデル。埋め込みは embeddinggemma-300m（出力768次元で
// word_schema の EMBEDDING_DIM(768) とそのまま一致する）。
export const WORKERS_AI_COMPLETION_MODEL = "@cf/openai/gpt-oss-120b";
export const WORKERS_AI_EMBEDDING_MODEL = "@cf/google/embeddinggemma-300m";

// env.AI が満たす最小インターフェース。workers-types の Ai はモデルIDごとの
// 型マップに縛られるため、ここでは緩い形で受けて出力を自前で検証する。
export interface AiClient {
	run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

// Workers AI のレスポンスから生成テキストを取り出す。
// モデル/入力形式によって { response: string } / { response: object } /
// Responses API 形（output[].content[].text）のいずれかで返るため吸収する。
const extractResponseText = (result: unknown): string => {
	if (typeof result === "string") return result;
	if (result != null && typeof result === "object") {
		const r = result as Record<string, unknown>;
		if (typeof r.response === "string") return r.response;
		// JSONモードでは response がパース済みオブジェクトで返ることがある。
		if (r.response != null && typeof r.response === "object") {
			return JSON.stringify(r.response);
		}
		if (Array.isArray(r.output)) {
			const texts: string[] = [];
			for (const item of r.output) {
				const message = item as {
					type?: string;
					content?: Array<{ type?: string; text?: string }>;
				};
				if (message?.type === "message" && Array.isArray(message.content)) {
					for (const part of message.content) {
						if (part?.type === "output_text" && typeof part.text === "string") {
							texts.push(part.text);
						}
					}
				}
			}
			if (texts.length > 0) return texts.join("");
		}
	}
	throw new Error("unexpected Workers AI response shape");
};

// ストリームの1イベントから本文の差分を取り出す。本文でないイベントは空文字。
// gpt-oss の SSE の中身は公式に定義が無いため、Workers AI が返しうる
// Responses API / { response } / Chat Completions の形を受け付ける。
const extractTextDelta = (value: unknown): string => {
	if (value == null || typeof value !== "object") return "";
	const event = value as {
		type?: unknown;
		delta?: unknown;
		response?: unknown;
		choices?: Array<{
			delta?: { content?: unknown };
			finish_reason?: unknown;
		}>;
	};

	if (typeof event.type === "string") {
		if (
			event.type === "error" ||
			event.type === "response.failed" ||
			event.type === "response.incomplete"
		) {
			throw new Error(`Workers AI stream ended with ${event.type}`);
		}
		// reasoning の差分など、本文以外の delta は混ぜない
		return event.type === "response.output_text.delta" &&
			typeof event.delta === "string"
			? event.delta
			: "";
	}
	if (typeof event.response === "string") return event.response;

	const choice = event.choices?.[0];
	if (choice?.finish_reason === "length") {
		throw new Error("Workers AI output was truncated");
	}
	return typeof choice?.delta?.content === "string" ? choice.delta.content : "";
};

export const createWorkersAiGenerator = (ai: AiClient): MeaningGenerator => ({
	maxAttempts: 3,
	async *stream(input, options) {
		// gpt-oss は Responses API 形式。構造化出力は text.format で指定する
		// （Chat Completions の response_format はこのモデルには渡らない）。
		const inputs = {
			instructions: MEANING_INSTRUCTIONS,
			input: buildMeaningPrompt(input),
			// 辞書の項目に深い推論は要らない。最初の文字が出るまでを短くする
			reasoning: { effort: "low" },
			text: {
				format: {
					type: "json_schema",
					name: "word_completion",
					schema: MEANING_JSON_SCHEMA,
					strict: true,
				},
			},
		};

		const result = await ai.run(WORKERS_AI_COMPLETION_MODEL, {
			...inputs,
			stream: true,
		});
		// stream の指定が効かないと、一括の応答がそのまま返る
		if (!(result instanceof ReadableStream)) {
			yield extractResponseText(result);
			return;
		}

		let hasText = false;
		try {
			for await (const event of parseSSE(result)) {
				options?.signal?.throwIfAborted();
				const delta = extractTextDelta(event);
				if (!delta) continue;
				hasText = true;
				yield delta;
			}
		} catch (error) {
			// 本文が出たあとの失敗は、書きかけを捨てて失敗にする
			if (hasText || options?.signal?.aborted) throw error;
			console.error("failed to read Workers AI stream", error);
		}
		if (hasText) return;

		// ストリームから本文を読めない形なら、一括の応答で取り直す
		console.warn("no text in Workers AI stream, falling back to non-streaming");
		yield extractResponseText(
			await ai.run(WORKERS_AI_COMPLETION_MODEL, inputs),
		);
	},
});

export interface GenerateEmbeddingParams {
	ai: AiClient;
	text: string;
	retry?: RetryOptions;
}

// L2正規化（コサイン距離自体はスケール不変だが、モデル出力の一貫性のため揃える）。
const normalize = (vector: number[]): number[] => {
	let sumSquares = 0;
	for (const v of vector) sumSquares += v * v;
	const norm = Math.sqrt(sumSquares);
	if (norm === 0) return vector;
	return vector.map((v) => v / norm);
};

// 埋め込みレスポンスからベクトルを取り出す。
// ネイティブ形 { data: number[][] } と OpenAI互換形 { data: [{ embedding }] } を吸収する。
const extractEmbeddingVector = (result: unknown): number[] | null => {
	if (result == null || typeof result !== "object") return null;
	const data = (result as { data?: unknown }).data;
	if (!Array.isArray(data) || data.length === 0) return null;
	const first = data[0];
	if (Array.isArray(first)) return first as number[];
	if (
		first != null &&
		typeof first === "object" &&
		Array.isArray((first as { embedding?: unknown }).embedding)
	) {
		return (first as { embedding: number[] }).embedding;
	}
	return null;
};

// テキストの埋め込みベクトルを生成する。EMBEDDING_DIM 次元の number[] を返す。
export async function generateEmbedding(
	params: GenerateEmbeddingParams,
): Promise<number[]> {
	const { ai, text, retry } = params;

	return withRetry(async () => {
		const result = await ai.run(WORKERS_AI_EMBEDDING_MODEL, { text: [text] });
		const values = extractEmbeddingVector(result);
		if (!values || values.length === 0) {
			throw new Error("embedding response contained no values");
		}
		if (values.length !== EMBEDDING_DIM) {
			throw new Error(
				`embedding dimension mismatch: expected ${EMBEDDING_DIM}, got ${values.length}`,
			);
		}
		return normalize(values);
	}, retry);
}
