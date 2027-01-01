import { parseSSE } from "@hudeato/shared";
import { describe, expect, it } from "vitest";
import { generateWordCompletion } from "../modules/ai/generate";
import {
	WORKERS_AI_COMPLETION_MODEL,
	createWorkersAiGenerator,
	generateEmbedding,
} from "../modules/ai/workers-ai";
import { createFakeAi } from "./fake-ai";

const ai = createFakeAi({ delayMs: 0 });
const generator = createWorkersAiGenerator(ai);

describe("ローカル開発用の AI", () => {
	it("本番の生成処理で辞書の語義が読める", async () => {
		const result = await generateWordCompletion({ generator, word: "木漏れ日" });
		expect(result.meanings[0].phonetic).toBe("こもれび");
	});

	it("辞書に無い言葉にも語義を返す", async () => {
		const result = await generateWordCompletion({ generator, word: "zzyzx" });
		expect(result.meanings[0].meaning).toContain("zzyzx");
	});

	it("stream なら Responses API の SSE で、本文が少しずつ届く", async () => {
		const stream = (await ai.run(WORKERS_AI_COMPLETION_MODEL, {
			input: "次の言葉「petrichor」の語義を説明してください。",
			stream: true,
		})) as ReadableStream<Uint8Array>;

		const deltas: string[] = [];
		const types: string[] = [];
		for await (const value of parseSSE(stream)) {
			const event = value as { type: string; delta?: string };
			types.push(event.type);
			if (event.type === "response.output_text.delta") deltas.push(event.delta!);
		}

		expect(deltas.length).toBeGreaterThan(1);
		expect(JSON.parse(deltas.join("")).meanings[0].phonetic).toBe("/ˈpet.rɪ.kɔːr/");
		expect(types.at(0)).toBe("response.created");
		expect(types.at(-1)).toBe("response.completed");
	});

	it("埋め込みは同じ文字列なら同じ 768 次元になる", async () => {
		const first = await generateEmbedding({ ai, text: "serendipity" });
		const second = await generateEmbedding({ ai, text: "serendipity" });
		expect(first).toHaveLength(768);
		expect(first).toEqual(second);
		expect(await generateEmbedding({ ai, text: "resilient" })).not.toEqual(first);
	});
});
