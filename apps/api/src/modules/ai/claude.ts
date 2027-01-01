import Anthropic from "@anthropic-ai/sdk";
import {
	MEANING_INSTRUCTIONS,
	MEANING_JSON_SCHEMA,
	buildMeaningPrompt,
	type MeaningGenerator,
} from "./generator";

// ===========================================================================
// Claude API による意味生成。ANTHROPIC_API_KEY がある環境で使う。
// ===========================================================================

export const DEFAULT_CLAUDE_COMPLETION_MODEL = "claude-haiku-5-5";

// thinking を含む出力全体の上限。語義3つの JSON に対して十分な余裕を持たせる。
const MAX_TOKENS = 8000;

// 応答が返らないまま言葉が補完中で残らないようにする
const REQUEST_TIMEOUT_MS = 60_000;

// テストで差し替えられるよう、使う分だけを型にする。
export interface ClaudeClient {
	messages: Pick<Anthropic["messages"], "stream">;
	beta: { messages: Pick<Anthropic["beta"]["messages"], "stream"> };
}

// モデルごとに受け付けるパラメータが違う。合わないものを送ると 400 になる。
const modelProfile = (model: string) => ({
	// 速さを優先して thinking を切る。Opus / Sonnet の 5.5 以降は切れない
	disableThinking: model.startsWith("claude-haiku-5-5"),
	// 断られたときにサーバー側で別のモデルに引き継ぐ
	useFallbacks: /^claude-(opus|sonnet)-5-[56]/.test(model),
	// Haiku 4.5 と Sonnet 4.5 は effort を受け付けない
	supportsEffort: !/^claude-(haiku|sonnet)-4-5/.test(model),
});

// 生成は終わったが、使える出力にならなかった。
export class ClaudeStopError extends Error {
	constructor(readonly stopReason: string | null) {
		super(`Claude stopped without a usable output: ${stopReason}`);
		this.name = "ClaudeStopError";
	}
}

export const createClaudeClient = (apiKey: string): ClaudeClient =>
	new Anthropic({ apiKey, timeout: REQUEST_TIMEOUT_MS });

export const createClaudeGenerator = (
	client: ClaudeClient,
	model: string = DEFAULT_CLAUDE_COMPLETION_MODEL,
): MeaningGenerator => ({
	// 429 や 5xx の再試行は SDK が行う
	maxAttempts: 1,
	async *stream(input, options) {
		const profile = modelProfile(model);
		const params = {
			model,
			max_tokens: MAX_TOKENS,
			system: MEANING_INSTRUCTIONS,
			messages: [{ role: "user" as const, content: buildMeaningPrompt(input) }],
			output_config: {
				format: {
					type: "json_schema" as const,
					schema: MEANING_JSON_SCHEMA as unknown as Record<string, unknown>,
				},
				...(profile.supportsEffort ? { effort: "low" as const } : {}),
			},
			...(profile.disableThinking
				? { thinking: { type: "disabled" as const } }
				: {}),
		};
		const requestOptions = { signal: options?.signal };

		try {
			const stream = profile.useFallbacks
				? client.beta.messages.stream(
						{
							...params,
							betas: ["server-side-fallback-2026-07-01"],
							fallbacks: "default",
						},
						requestOptions,
					)
				: client.messages.stream(params, requestOptions);

			for await (const event of stream) {
				if (
					event.type === "content_block_delta" &&
					event.delta.type === "text_delta"
				) {
					yield event.delta.text;
				}
			}

			// refusal / max_tokens / schema_enforcement_failed の出力は保存しない
			const { stop_reason: stopReason } = await stream.finalMessage();
			if (stopReason !== "end_turn") throw new ClaudeStopError(stopReason);
		} catch (error) {
			// 応答の本文やヘッダーをログに残さないよう、状態と種類だけにする
			if (error instanceof Anthropic.APIError) {
				throw new Error(
					`Claude API error: ${error.status ?? "no response"} ${error.name}`,
				);
			}
			throw error;
		}
	},
});
