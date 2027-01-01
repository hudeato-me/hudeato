import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import {
	ClaudeStopError,
	createClaudeGenerator,
	type ClaudeClient,
} from "./claude";
import { generateWordCompletion } from "./generate";

const OUTPUT = JSON.stringify({
	meanings: [{ meaning: "はかない", partOfSpeech: "形容詞" }],
});

// SDK の MessageStream のうち、使う部分（イベントの反復と finalMessage）だけを真似る。
const fakeStream = (
	chunks: string[],
	stopReason: string,
	failure?: Error,
) => ({
	async *[Symbol.asyncIterator]() {
		yield { type: "message_start" };
		// 本文でない差分は混ぜない
		yield {
			type: "content_block_delta",
			delta: { type: "thinking_delta", thinking: "考え中" },
		};
		for (const text of chunks) {
			yield {
				type: "content_block_delta",
				delta: { type: "text_delta", text },
			};
		}
		if (failure) throw failure;
	},
	finalMessage: async () => ({ stop_reason: stopReason }),
});

const fakeClient = (
	stream: () => ReturnType<typeof fakeStream> = () =>
		fakeStream([OUTPUT.slice(0, 20), OUTPUT.slice(20)], "end_turn"),
) => {
	const messages = vi.fn(stream);
	const beta = vi.fn(stream);
	const client = {
		messages: { stream: messages },
		beta: { messages: { stream: beta } },
	} as unknown as ClaudeClient;
	return { client, messages, beta };
};

const generate = (client: ClaudeClient, model?: string) =>
	generateWordCompletion({
		generator: createClaudeGenerator(client, model),
		word: "ephemeral",
		retry: { baseDelayMs: 0 },
	});

describe("createClaudeGenerator", () => {
	it("既定のモデルは thinking を切り、構造化出力と effort low で呼ぶ", async () => {
		const { client, messages, beta } = fakeClient();

		const result = await generate(client);

		expect(result.meanings[0].meaning).toBe("はかない");
		expect(beta).not.toHaveBeenCalled();
		const [params] = messages.mock.calls[0] as unknown as [
			Record<string, unknown>,
		];
		expect(params).toMatchObject({
			model: "claude-haiku-5-5",
			thinking: { type: "disabled" },
			output_config: { effort: "low", format: { type: "json_schema" } },
		});
		// 受け付けないパラメータは送らない
		for (const key of ["temperature", "top_p", "top_k", "fallbacks", "betas"]) {
			expect(params).not.toHaveProperty(key);
		}
	});

	it.each(["claude-opus-5-6", "claude-sonnet-5-6"])(
		"%s は thinking を指定せず、fallbacks を付けて呼ぶ",
		async (model) => {
			const { client, messages, beta } = fakeClient();

			await generate(client, model);

			expect(messages).not.toHaveBeenCalled();
			const [params] = beta.mock.calls[0] as unknown as [
				Record<string, unknown>,
			];
			expect(params).toMatchObject({
				model,
				betas: ["server-side-fallback-2026-07-01"],
				fallbacks: "default",
			});
			expect(params).not.toHaveProperty("thinking");
		},
	);

	it("effort を受け付けないモデルには付けない", async () => {
		const { client, messages } = fakeClient();

		await generate(client, "claude-haiku-4-5");

		const [params] = messages.mock.calls[0] as unknown as [
			{ output_config: Record<string, unknown> },
		];
		expect(params.output_config).not.toHaveProperty("effort");
		expect(params).not.toHaveProperty("thinking");
	});

	it.each(["refusal", "max_tokens", "schema_enforcement_failed"])(
		"stop_reason が %s なら、読める出力でも失敗にして作り直さない",
		async (stopReason) => {
			const { client, messages } = fakeClient(() =>
				fakeStream([OUTPUT], stopReason),
			);

			await expect(generate(client)).rejects.toThrow(ClaudeStopError);
			expect(messages).toHaveBeenCalledTimes(1);
		},
	);

	it("APIの例外は状態だけを残して失敗にし、SDK の外では再試行しない", async () => {
		const apiError = new Anthropic.RateLimitError(
			429,
			{ error: { message: "secret detail" } },
			"secret detail",
			new Headers(),
		);
		const { client, messages } = fakeClient(() =>
			fakeStream([], "end_turn", apiError),
		);

		await expect(generate(client)).rejects.toThrow(/Claude API error: 429/);
		await expect(generate(client)).rejects.not.toThrow(/secret detail/);
		expect(messages).toHaveBeenCalledTimes(2);
	});

	it("中断の signal を SDK に渡す", async () => {
		const { client, messages } = fakeClient();
		const controller = new AbortController();

		await generateWordCompletion({
			generator: createClaudeGenerator(client),
			word: "ephemeral",
			signal: controller.signal,
		});

		const [, options] = messages.mock.calls[0] as unknown as [
			unknown,
			{ signal: AbortSignal },
		];
		expect(options.signal).toBe(controller.signal);
	});
});
