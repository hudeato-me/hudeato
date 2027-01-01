import type { Queue } from "@cloudflare/workers-types";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { user, word, wordMeaning, wordSet } from "../../db";
import { createTestDb } from "../../test/helpers";
import { createTestContext, type TestContext } from "../../test/setup";
import type { Bindings } from "../../types";
import { handleWordCompletionQueue, type WordCompletionMessage } from "./completion";
import type { MeaningGenerator } from "./generator";
import { runCompletionJob } from "./job";

let ctx: TestContext & { _applyMigrations: () => Promise<void> };
let db: ReturnType<typeof createTestDb>;

const message: WordCompletionMessage = {
	wordId: "job-word",
	userId: "job-user",
	wordSetId: "job-set",
	lang: "ja",
	prompt: null,
};

const cache = { get: async () => null, put: async () => {} };

const currentWord = () =>
	db.query.word.findFirst({ where: eq(word.id, message.wordId) });

beforeAll(async () => {
	ctx = createTestContext() as typeof ctx;
	await ctx._applyMigrations();
	db = createTestDb(ctx);
	await db
		.insert(user)
		.values({ id: "job-user", name: "J", email: "job@example.com" });
	await db
		.insert(wordSet)
		.values({ id: "job-set", userId: "job-user", name: "S" });
});

beforeEach(async () => {
	await db.delete(word);
	await db.insert(word).values({
		id: message.wordId,
		userId: "job-user",
		wordSetId: "job-set",
		text: "tide",
		completionStatus: "pending",
	});
});

afterAll(() => ctx.cleanup());

describe("runCompletionJob", () => {
	it("中断されたら結果を反映せず、キューに引き継ぐ", async () => {
		let finish = () => {};
		const generator: MeaningGenerator = {
			maxAttempts: 3,
			async *stream() {
				await new Promise<void>((resolve) => {
					finish = resolve;
				});
				yield JSON.stringify({ meanings: [{ meaning: "遅れて届いた意味" }] });
			},
		};
		const order: string[] = [];
		const send = vi.fn(async () => void order.push("send"));
		const controller = new AbortController();

		const job = runCompletionJob(
			{
				db,
				generator,
				cache,
				quota: {
					reserve: async () => async () => {
						await new Promise((resolve) => setTimeout(resolve, 5));
						order.push("release");
					},
				},
				queue: { send } as unknown as Queue<WordCompletionMessage>,
			},
			message,
			{ signal: controller.signal },
		);
		setTimeout(() => controller.abort(new Error("deadline")), 20);

		await expect(job).resolves.toBe("retrying");
		expect(send).toHaveBeenCalledWith(message);
		// 何も得られなかった分は、引き継ぐ前に返し終える（Worker が打ち切られても数えたままにしない）
		expect(order).toEqual(["release", "send"]);
		// 打ち切ったあとに生成が届いても書き込まない
		finish();
		await new Promise((resolve) => setTimeout(resolve, 30));
		expect(await db.query.wordMeaning.findMany()).toHaveLength(0);
		expect((await currentWord())?.completionStatus).toBe("pending");
	});
});

describe("handleWordCompletionQueue", () => {
	const deliver = async (run: () => Promise<unknown>) => {
		const ack = vi.fn();
		const retry = vi.fn();
		await handleWordCompletionQueue(
			{
				messages: [{ body: message, attempts: 1, ack, retry }],
			} as unknown as Parameters<typeof handleWordCompletionQueue>[0],
			{
				TURSO_DATABASE_URL: `file:${ctx.dbPath}`,
				AI: { run },
				MEANING_CACHE: cache,
			} as unknown as Bindings,
		);
		return { ack, retry };
	};

	it("補完中でない言葉のメッセージは、生成せずに ack する", async () => {
		await db.update(word).set({ completionStatus: "done" });
		const run = vi.fn();

		const { ack } = await deliver(run);

		expect(run).not.toHaveBeenCalled();
		expect(ack).toHaveBeenCalled();
	});

	it("補完中の言葉は生成して反映する", async () => {
		const run = vi.fn(async (model: string) =>
			model.includes("embedding")
				? { data: [new Array<number>(768).fill(1)] }
				: { response: JSON.stringify({ meanings: [{ meaning: "潮" }] }) },
		);

		const { ack } = await deliver(run as unknown as () => Promise<unknown>);

		expect(ack).toHaveBeenCalled();
		expect((await currentWord())?.completionStatus).toBe("done");
		expect(
			await db.query.wordMeaning.findMany({
				where: eq(wordMeaning.wordId, message.wordId),
			}),
		).toMatchObject([{ meaning: "潮" }]);
	});
});
