import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hasEmptyCompletionFields } from "../modules/ai/completion";
import { createWorkerContext, type WorkerContext } from "./worker";

// 以前の保存で入った「意味なし」の行が、学習や一覧に混ざらないことを本物の API で確かめる。

let ctx: WorkerContext;

beforeAll(async () => {
	ctx = await createWorkerContext();
});

afterAll(async () => {
	await ctx.cleanup();
});

describe("保存済みの「意味なし」", () => {
	it("4択の問題と選択肢・単語帳・学習の数・ホームに出ない", async () => {
		const { device } = await ctx.signUp("legacy-meaning@example.com");
		const setResponse = await device.post("/api/v1/sets", { name: "英単語" });
		const setId = ((await setResponse.json()) as { data: { id: string } }).data.id;
		const register = async (text: string, meaning: string) => {
			const response = await device.post(`/api/v1/sets/${setId}/words`, {
				text,
				meanings: [{ slot: 1, meaning }],
			});
			return ((await response.json()) as { data: { id: string } }).data.id;
		};
		for (const [text, meaning] of [
			["resilient", "立ち直りが早い"],
			["ephemeral", "はかない"],
			["mellow", "まろやかな"],
			["candid", "率直な"],
		]) {
			await register(text, meaning);
		}
		const legacyId = await register("legacy", "あとで書き換える");
		await ctx.db.run(
			sql`update word_meaning set meaning = '意味なし' where word_id = ${legacyId}`,
		);
		const textOf = async (path: string) => (await device.send(path)).text();

		for (let i = 0; i < 5; i++) {
			const quiz = await textOf(`/api/v1/quiz/${setId}?scope=all&direction=wordToMeaning&count=20`);
			expect(quiz).not.toContain("意味なし");
			expect(quiz).not.toContain(legacyId);
		}
		const cards = await textOf(`/api/v1/cards/${setId}`);
		expect(cards).toContain("resilient");
		expect(cards).not.toContain(legacyId);
		const summary = await textOf(`/api/v1/study/${setId}/summary`);
		expect(summary).not.toContain("意味なし");
		const dashboard = await textOf(`/api/dashboard/summary?wordSetId=${setId}`);
		expect(dashboard).not.toContain("意味なし");
		expect(await textOf(`/api/v1/sets/${setId}/words/${legacyId}`)).not.toContain("意味なし");
	});

	it("送られてきても空欄と数え、AI に書いてもらう対象になる", () => {
		const filled = {
			meaning: "意味なし",
			partOfSpeech: "名詞",
			phonetic: "x",
			example: "x",
			collocation: "x",
			synonym: "x",
			etymology: "x",
		};

		expect(hasEmptyCompletionFields([filled])).toBe(true);
		expect(hasEmptyCompletionFields([{ ...filled, meaning: "意味" }])).toBe(false);
	});
});
