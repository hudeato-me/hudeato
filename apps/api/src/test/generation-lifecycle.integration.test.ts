import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { aiUsage, word, wordEmbedding, wordMeaning } from "../db";
import { createFakeAi } from "../dev/fake-ai";
import { createMemoryKv } from "../dev/fake-kv";
import { createWorkerContext, type WorkerContext } from "./worker";

// 生成の途中で画面を閉じる・言葉を消す、という場面を本物の Worker で確かめる。

const queueSend = vi.fn(async () => {});
let ctx: WorkerContext;

beforeAll(async () => {
	ctx = await createWorkerContext({
		AI: createFakeAi({ delayMs: 200 }),
		MEANING_CACHE: createMemoryKv(),
		WORD_COMPLETION_QUEUE: { send: queueSend } as never,
		// 課金を有効にして、AI の利用回数を数える
		POLAR_ACCESS_TOKEN: "polar-test-token",
		POLAR_WEBHOOK_SECRET: "polar-test-secret",
		POLAR_PRO_PRODUCT_ID: "prod-pro",
	});
});

afterAll(async () => {
	await ctx.cleanup();
});

beforeEach(() => {
	queueSend.mockClear();
});

const setUp = async (email: string) => {
	const { device, userId } = await ctx.signUp(email);
	const response = await device.post("/api/v1/sets", { name: "英単語" });
	const { data } = (await response.json()) as { data: { id: string } };
	return { device, userId, setId: data.id };
};

const usageOf = async (userId: string) =>
	(await ctx.db.select().from(aiUsage).where(eq(aiUsage.userId, userId)))[0]?.count ?? 0;

const rowsOf = async (wordId: string) => ({
	words: await ctx.db.select().from(word).where(eq(word.id, wordId)),
	meanings: await ctx.db.select().from(wordMeaning).where(eq(wordMeaning.wordId, wordId)),
	embeddings: await ctx.db
		.select()
		.from(wordEmbedding)
		.where(eq(wordEmbedding.wordId, wordId)),
});

// 裏の処理は途中で次の処理を積むので、増えなくなるまで待つ
const settle = async () => {
	let count = -1;
	while (count !== ctx.background.length) {
		count = ctx.background.length;
		await Promise.all(ctx.background);
	}
};

// SSE で登録し、最初の知らせ（created）まで読んだところで返す
const startCapture = async (
	device: Awaited<ReturnType<typeof setUp>>["device"],
	setId: string,
	text: string,
) => {
	const response = await device.post(
		`/api/v1/sets/${setId}/words`,
		{ text, meanings: [], autoComplete: true },
		{ Accept: "text/event-stream" },
	);
	const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
	let received = "";
	while (!received.includes("\n\n")) {
		received += (await reader.read()).value ?? "";
	}
	const wordId = /"wordId":"([^"]+)"/.exec(received)![1];
	const rest = async () => {
		for (;;) {
			const { value, done } = await reader.read();
			if (done) return received;
			received += value;
		}
	};
	return { wordId, reader, rest };
};

describe("生成の途中で画面が閉じられたとき", () => {
	it("残りは最後まで進んで保存し、利用回数は1回だけ数える", async () => {
		const { device, userId, setId } = await setUp("disconnect@example.com");
		const { wordId, reader } = await startCapture(device, setId, "lighthouse");

		await reader.cancel();
		await settle();

		const rows = await rowsOf(wordId);
		expect(rows.words[0].completionStatus).toBe("done");
		expect(rows.meanings.length).toBeGreaterThan(0);
		expect(await usageOf(userId)).toBe(1);
		expect(queueSend).not.toHaveBeenCalled();
	});
});

describe("生成の途中で言葉を消したとき", () => {
	it("画面には見つからないことを伝え、行を残さず、再試行もしない", async () => {
		const { device, userId, setId } = await setUp("delete-while-streaming@example.com");
		const { wordId, rest } = await startCapture(device, setId, "driftwood");

		const deleted = await device.send(`/api/v1/sets/${setId}/words/${wordId}`, {
			method: "DELETE",
		});
		const events = await rest();
		await settle();

		expect(deleted.status).toBe(200);
		expect(events).toContain('"type":"error"');
		expect(events).not.toContain('"type":"done"');
		expect(await rowsOf(wordId)).toEqual({ words: [], meanings: [], embeddings: [] });
		expect(queueSend).not.toHaveBeenCalled();
		// AI は呼んだあとなので、1回として数える
		expect(await usageOf(userId)).toBe(1);
	});

	it("裏で補完している言葉を消しても、静かに終わる", async () => {
		const { device, setId } = await setUp("delete-in-background@example.com");
		const response = await device.post(`/api/v1/sets/${setId}/words`, {
			text: "seashell",
			meanings: [],
			autoComplete: true,
		});
		const { data } = (await response.json()) as { data: { id: string } };
		const errors = vi.spyOn(console, "error").mockImplementation(() => {});

		await device.send(`/api/v1/sets/${setId}/words/${data.id}`, { method: "DELETE" });
		await settle();

		expect(await rowsOf(data.id)).toEqual({ words: [], meanings: [], embeddings: [] });
		expect(queueSend).not.toHaveBeenCalled();
		expect(errors).not.toHaveBeenCalled();
		errors.mockRestore();
	});
});
