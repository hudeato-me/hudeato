import { CompletionStreamEventSchema, PLAN_LIMITS, type CompletionStreamEvent } from "@hudeato/schema";
import { parseSSE } from "@hudeato/shared";
import { and, count, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { aiUsage, createDb, subscription, user, word, wordSet } from "../db";
import { createFakeAi } from "../dev/fake-ai";
import { createMemoryKv } from "../dev/fake-kv";
import { meaningCacheKey } from "../modules/ai/cache";
import { handleWordCompletionQueue, type WordCompletionMessage } from "../modules/ai/completion";
import type { AiClient } from "../modules/ai/workers-ai";
import { usageMonth } from "../modules/billing/limits";
import { PRO_PRODUCT_ID, WEBHOOK_SECRET } from "../test/billing";
import { createWorkerContext, type WorkerContext } from "../test/worker";

// ===========================================================================
// プランの上限が言葉の登録・AI 補完・アカウント削除につながっていること
// （本番の Worker をそのまま使い、AI と Polar への通信だけを差し替える）
// ===========================================================================

const polar = vi.hoisted(() => ({ customers: { deleteExternal: vi.fn() } }));

vi.mock("../modules/billing/polar-client", () => ({
	createPolarClient: () => polar,
}));

const AI_MAX = PLAN_LIMITS.free.aiCompletionsPerMonth as number;
const WORD_MAX = PLAN_LIMITS.free.words as number;

let ctx: WorkerContext;
let db: ReturnType<typeof createDb>;
let account: Awaited<ReturnType<WorkerContext["signUp"]>>;
let setId: string;
let aiRun: ReturnType<typeof vi.fn>;
let queued: WordCompletionMessage[];
let sequence = 0;

const fakeAi = createFakeAi({ delayMs: 0 });

const useAi = (run: AiClient["run"]) => {
	aiRun = vi.fn(run);
	ctx.env.AI = { run: aiRun as AiClient["run"] };
};

const completionCalls = () =>
	aiRun.mock.calls.filter(([model]) => !String(model).includes("embedding")).length;

const settle = async () => {
	for (let i = 0; i < ctx.background.length; i++) await ctx.background[i];
};

const setUsage = async (used: number) => {
	await db
		.insert(aiUsage)
		.values({ userId: account.userId, month: usageMonth(), count: used })
		.onConflictDoUpdate({ target: [aiUsage.userId, aiUsage.month], set: { count: used } });
};

const usage = async () =>
	(
		await db.query.aiUsage.findFirst({
			where: and(eq(aiUsage.userId, account.userId), eq(aiUsage.month, usageMonth())),
		})
	)?.count ?? 0;

const storedWord = async (id: string) =>
	db.query.word.findFirst({ where: eq(word.id, id) });

const register = (text: string, extra: Record<string, unknown> = {}, headers?: Record<string, string>) =>
	account.device.post(
		`/api/v1/sets/${setId}/words`,
		{ text, meanings: [], autoComplete: true, ...extra },
		headers,
	);

const SSE = { Accept: "text/event-stream" };

const readEvents = async (res: Response): Promise<CompletionStreamEvent[]> => {
	const events: CompletionStreamEvent[] = [];
	for await (const event of parseSSE(res.body!)) {
		events.push(CompletionStreamEventSchema.parse(event));
	}
	await settle();
	return events;
};

const registeredId = async (res: Response) =>
	((await res.json()) as { data: { id: string; completionStatus: string } }).data;

beforeAll(async () => {
	ctx = await createWorkerContext({
		POLAR_ACCESS_TOKEN: "polar-test-token",
		POLAR_WEBHOOK_SECRET: WEBHOOK_SECRET,
		POLAR_PRO_PRODUCT_ID: PRO_PRODUCT_ID,
		POLAR_SERVER: "sandbox",
		MEANING_CACHE: createMemoryKv(),
		WORD_COMPLETION_QUEUE: {
			send: async (message: WordCompletionMessage) => {
				queued.push(message);
			},
		} as never,
	});
	db = createDb(ctx.env.TURSO_DATABASE_URL, "");
});

beforeEach(async () => {
	queued = [];
	useAi(fakeAi.run);
	// テストごとに別の利用者にして、件数と回数を混ぜない
	sequence += 1;
	account = await ctx.signUp(`limits-${sequence}@example.com`);
	const res = await account.device.post("/api/v1/sets", { name: "S" });
	setId = ((await res.json()) as { data: { id: string } }).data.id;
});

afterAll(() => ctx.cleanup());

describe("言葉の上限", () => {
	it("上限に達した登録は 402 で、何も保存しない", async () => {
		const rows = Array.from({ length: WORD_MAX }, (_, i) => ({
			id: `full-${sequence}-${i}`,
			userId: account.userId,
			wordSetId: setId,
			text: `w${i}`,
		}));
		await db.insert(word).values(rows);

		const res = await register("overflow", {}, SSE);

		expect(res.status).toBe(402);
		expect(await res.json()).toEqual({
			error: "limit_exceeded",
			limit: "words",
			plan: "free",
			max: WORD_MAX,
		});
		const [{ total }] = await db
			.select({ total: count() })
			.from(word)
			.where(eq(word.userId, account.userId));
		expect(total).toBe(WORD_MAX);
	});
});

describe("AI 補完の回数", () => {
	it("AI を呼んだ登録は1回と数え、共有キャッシュで足りた登録は数えない", async () => {
		await readEvents(await register("serendipity", {}, SSE));
		expect(await usage()).toBe(1);

		const calls = completionCalls();
		const events = await readEvents(await register("serendipity", {}, SSE));

		expect(events.at(-1)?.type).toBe("done");
		expect(completionCalls()).toBe(calls);
		expect(await usage()).toBe(1);
	});

	it("上限でも登録は成功し、SSE は created のあと limit 付きの error を返す", async () => {
		await setUsage(AI_MAX);

		const res = await register("petrichor", {}, SSE);
		const events = await readEvents(res);

		expect(res.status).toBe(201);
		expect(events.map((e) => e.type)).toEqual(["created", "error"]);
		expect(events[1]).toMatchObject({ retrying: false, limit: "aiCompletions" });
		const created = events[0] as Extract<CompletionStreamEvent, { type: "created" }>;
		expect((await storedWord(created.wordId))?.completionStatus).toBe("done");
		expect(completionCalls()).toBe(0);
		expect(queued).toEqual([]);
		expect(await usage()).toBe(AI_MAX);
	});

	it("上限の JSON の登録は、補完せず done で返す", async () => {
		await setUsage(AI_MAX);

		const res = await register("wanderlust");
		const data = await registeredId(res);
		await settle();

		expect(res.status).toBe(201);
		expect(data.completionStatus).toBe("done");
		expect((await storedWord(data.id))?.completionStatus).toBe("done");
		expect(completionCalls()).toBe(0);
	});

	it("上限でも、共有キャッシュにある言葉は補完する", async () => {
		await ctx.env.MEANING_CACHE.put(
			meaningCacheKey("luminous", "ja"),
			JSON.stringify([{ meaning: "光を放つ" }]),
		);
		await setUsage(AI_MAX);

		const events = await readEvents(await register("luminous", {}, SSE));

		expect(events.at(-1)).toMatchObject({ type: "done", meanings: [{ meaning: "光を放つ" }] });
	});

	it("指示つきの補完し直しは、上限なら JSON は 402、SSE は limit の error で、失敗の表示は保つ", async () => {
		await db.insert(word).values({
			id: `retry-${sequence}`,
			userId: account.userId,
			wordSetId: setId,
			text: "solitude",
			completionStatus: "failed",
		});
		await setUsage(AI_MAX);
		const path = `/api/v1/sets/${setId}/words/retry-${sequence}/complete`;

		const json = await account.device.post(path, { prompt: "文学的に" });
		expect(json.status).toBe(402);
		expect(await json.json()).toMatchObject({ limit: "aiCompletions", max: AI_MAX });

		const events = await readEvents(await account.device.post(path, {}, SSE));
		expect(events).toMatchObject([{ type: "error", limit: "aiCompletions" }]);
		expect((await storedWord(`retry-${sequence}`))?.completionStatus).toBe("failed");
	});

	it("失敗した分は返し、キューの再試行で成功しても1回だけ数える", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		useAi(async () => {
			throw new Error("ai down");
		});
		const events = await readEvents(await register("eloquent", { completionPrompt: "短く" }, SSE));
		expect(events.at(-1)).toMatchObject({ type: "error", retrying: true });
		expect(await usage()).toBe(0);

		const deliver = async () => {
			const ack = vi.fn();
			const retry = vi.fn();
			await handleWordCompletionQueue(
				{ messages: [{ body: queued[0], attempts: 1, ack, retry }] } as never,
				ctx.env,
			);
			return { ack, retry };
		};
		expect((await deliver()).retry).toHaveBeenCalled();
		expect(await usage()).toBe(0);

		useAi(fakeAi.run);
		expect((await deliver()).ack).toHaveBeenCalled();
		expect(await usage()).toBe(1);
		vi.restoreAllMocks();
	});

	it("キューの処理中に上限へ達していたら、再試行せず補完中も残さない", async () => {
		await db.insert(word).values({
			id: `queued-${sequence}`,
			userId: account.userId,
			wordSetId: setId,
			text: "meticulous",
			completionStatus: "pending",
		});
		await setUsage(AI_MAX);
		const ack = vi.fn();
		const retry = vi.fn();

		await handleWordCompletionQueue(
			{
				messages: [
					{
						body: {
							wordId: `queued-${sequence}`,
							userId: account.userId,
							wordSetId: setId,
							lang: "ja",
							prompt: null,
						},
						attempts: 1,
						ack,
						retry,
					},
				],
			} as never,
			ctx.env,
		);

		expect(ack).toHaveBeenCalled();
		expect(retry).not.toHaveBeenCalled();
		expect(completionCalls()).toBe(0);
		expect((await storedWord(`queued-${sequence}`))?.completionStatus).toBe("done");
	});
});

describe("持ち主の確認", () => {
	it("他人のセットには言葉を足せない", async () => {
		await db.insert(user).values({ id: `victim-${sequence}`, name: "V", email: `v${sequence}@example.com` });
		await db.insert(wordSet).values({ id: `victim-set-${sequence}`, userId: `victim-${sequence}`, name: "V" });

		const res = await account.device.post(`/api/v1/sets/victim-set-${sequence}/words`, {
			text: "intrude",
			meanings: [],
			autoComplete: true,
		});

		expect(res.status).toBe(404);
		expect(
			await db.query.word.findMany({ where: eq(word.wordSetId, `victim-set-${sequence}`) }),
		).toEqual([]);
	});

	it("他人の画像キーを言葉に付けられない", async () => {
		const foreign = "users/someone-else/photo.jpg";

		expect((await register("theft", { imageKey: foreign })).status).toBe(400);

		const own = await registeredId(await register("mine"));
		await settle();
		const put = await account.device.send(`/api/v1/sets/${setId}/words/${own.id}`, {
			method: "PUT",
			body: { text: "mine", meanings: [{ meaning: "私の", slot: 1 }], imageKey: foreign },
		});
		expect(put.status).toBe(400);
		expect((await storedWord(own.id))?.imageKey).toBeNull();
	});
});

describe("アカウント削除", () => {
	it("消す前にサブスクを解約する。解約に失敗したら何も消さない", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		await db.insert(subscription).values({ userId: account.userId, plan: "pro", status: "active" });
		const remove = () =>
			account.device.post("/api/auth/delete-user", { password: account.password });
		const exists = async () =>
			(await db.query.user.findFirst({ where: eq(user.id, account.userId) })) !== undefined;

		polar.customers.deleteExternal.mockRejectedValueOnce(new Error("down"));
		expect((await remove()).ok).toBe(false);
		expect(await exists()).toBe(true);

		polar.customers.deleteExternal.mockResolvedValueOnce(undefined);
		expect((await remove()).status).toBe(200);
		expect(await exists()).toBe(false);
		expect(polar.customers.deleteExternal).toHaveBeenLastCalledWith({
			externalId: account.userId,
			anonymize: true,
		});
		vi.restoreAllMocks();
	});
});
