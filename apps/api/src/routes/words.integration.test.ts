import { CompletionStreamEventSchema, type CompletionStreamEvent } from "@hudeato/schema";
import { parseSSE } from "@hudeato/shared";
import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { user, word, wordEmbedding, wordMeaning, wordSet } from "../db";
import { createFakeAi } from "../dev/fake-ai";
import { createMemoryKv } from "../dev/fake-kv";
import { meaningCacheKey } from "../modules/ai/cache";
import type { AiClient } from "../modules/ai/workers-ai";
import { createTestDb } from "../test/helpers";
import { createTestContext, type TestContext } from "../test/setup";
import type { Bindings, WordsRouteVariables } from "../types";
import words from "./words";

const userId = "words-user";
const setId = "words-set";
const otherUserId = "words-other-user";
const otherSetId = "words-other-set";
const base = `/sets/${setId}/words`;

let ctx: TestContext & { _applyMigrations: () => Promise<void> };
let db: ReturnType<typeof createTestDb>;
let env: Bindings;
let queueSend: ReturnType<typeof vi.fn>;
let aiRun: ReturnType<typeof vi.fn>;
let background: Promise<unknown>[];
let app: Hono;

const executionContext = {
	waitUntil: (promise: Promise<unknown>) => {
		background.push(promise);
	},
	passThroughOnException: () => {},
	props: {},
};

// waitUntil に渡した処理（その中から足されたものも）が終わるまで待つ。
const settle = async () => {
	for (let i = 0; i < background.length; i++) await background[i];
};

const useAi = (ai: AiClient) => {
	aiRun = vi.fn(ai.run);
	env.AI = { run: aiRun as AiClient["run"] };
};

const completionCalls = () =>
	aiRun.mock.calls.filter(([model]) => !String(model).includes("embedding")).length;

const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
	app.request(
		path,
		{
			method,
			headers: {
				...(body === undefined ? {} : { "Content-Type": "application/json" }),
				...headers,
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		},
		env,
		executionContext,
	);

const stream = (path: string, body: unknown) =>
	send("POST", path, body, { Accept: "text/event-stream" });

const readEvents = async (res: Response): Promise<CompletionStreamEvent[]> => {
	const events: CompletionStreamEvent[] = [];
	for await (const event of parseSSE(res.body!)) {
		events.push(CompletionStreamEventSchema.parse(event));
	}
	return events;
};

const newWord = (text: string, extra: Record<string, unknown> = {}) => ({
	text,
	meanings: [],
	autoComplete: true,
	...extra,
});

const findWord = (id: string) => db.query.word.findFirst({ where: eq(word.id, id) });
const meaningsOf = (id: string) =>
	db.query.wordMeaning.findMany({
		where: eq(wordMeaning.wordId, id),
		orderBy: [asc(wordMeaning.slot)],
	});

const insertWords = async (
	rows: Array<{
		id: string;
		text: string;
		createdAt?: Date;
		isMastered?: boolean;
		meaning?: string;
		owner?: { userId: string; wordSetId: string };
		completionStatus?: "pending" | "done" | "failed";
		updatedAt?: Date;
	}>,
) => {
	for (const { meaning, owner, ...row } of rows) {
		await db.insert(word).values({ userId, wordSetId: setId, ...owner, ...row });
		if (meaning !== undefined) {
			await db
				.insert(wordMeaning)
				.values({ id: `${row.id}-m1`, wordId: row.id, meaning, slot: 1 });
		}
	}
};

// 本文を1文字ぶん出したあと、release するまで続きを出さない生成
const gatedAi = () => {
	const output = JSON.stringify({ meanings: [{ meaning: "切断後に届いた意味" }] });
	const encoder = new TextEncoder();
	const chunk = (delta: string) =>
		encoder.encode(
			`data: ${JSON.stringify({ type: "response.output_text.delta", delta })}\n\n`,
		);
	let release = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	const ai: AiClient = {
		run: async (model, inputs) => {
			if (model.includes("embedding")) return createFakeAi().run(model, inputs);
			return new ReadableStream<Uint8Array>({
				async start(controller) {
					controller.enqueue(chunk(output.slice(0, 30)));
					await gate;
					controller.enqueue(chunk(output.slice(30)));
					controller.close();
				},
			});
		},
	};
	return { ai, release };
};

const failingAi: AiClient = {
	run: async () => {
		throw new Error("ai down");
	},
};

beforeAll(async () => {
	ctx = createTestContext() as typeof ctx;
	await ctx._applyMigrations();
	db = createTestDb(ctx);
	await db.insert(user).values([
		{ id: userId, name: "W", email: "words@example.com" },
		{ id: otherUserId, name: "O", email: "words-other@example.com" },
	]);
	await db.insert(wordSet).values([
		{ id: setId, userId, name: "S" },
		{ id: otherSetId, userId: otherUserId, name: "O" },
	]);

	const auth = createMiddleware<{ Variables: WordsRouteVariables }>(async (c, next) => {
		c.set("userId", userId);
		c.set("db", db);
		await next();
	});
	app = new Hono().use("*", auth).route("/sets/:setId/words", words) as unknown as Hono;
});

beforeEach(async () => {
	await db.delete(word);
	background = [];
	queueSend = vi.fn(async () => {});
	env = {
		MEANING_CACHE: createMemoryKv(),
		WORD_COMPLETION_QUEUE: { send: queueSend },
		IMAGES_BUCKET: {},
	} as unknown as Bindings;
	useAi(createFakeAi({ delayMs: 0 }));
});

afterAll(() => ctx.cleanup());

describe("POST /words (SSE)", () => {
	it("created → partial（累積）→ done の順に返し、保存まで終える", async () => {
		useAi(createFakeAi({ delayMs: 400 }));

		const res = await stream(base, newWord("serendipity"));

		expect(res.status).toBe(201);
		expect(res.headers.get("content-type")).toContain("text/event-stream");
		const events = await readEvents(res);
		await settle();

		const types = events.map((e) => e.type);
		expect(types[0]).toBe("created");
		expect(types.at(-1)).toBe("done");
		expect(types.slice(1, -1).length).toBeGreaterThan(1);
		expect(new Set(types.slice(1, -1))).toEqual(new Set(["partial"]));

		const [created, done] = [events[0], events.at(-1)!];
		if (created.type !== "created" || done.type !== "done") throw new Error("unreachable");
		expect(created.completionStatus).toBe("pending");
		// 途中経過は差分ではなく、毎回そこまでの全体
		for (const event of events) {
			if (event.type !== "partial") continue;
			expect(done.meanings[0].meaning.startsWith(event.meanings[0].meaning ?? "")).toBe(true);
		}
		expect(done.meanings[0]).toMatchObject({ slot: 1, source: null, isRemembered: false });
		expect(await meaningsOf(created.wordId)).toHaveLength(done.meanings.length);
		expect((await findWord(created.wordId))?.completionStatus).toBe("done");
		expect(await db.query.wordEmbedding.findMany({ columns: { wordId: true } })).toHaveLength(1);
		expect(queueSend).not.toHaveBeenCalled();
	});

	it("キャッシュにある言葉は AI を呼ばずに done まで返す", async () => {
		await env.MEANING_CACHE.put(
			meaningCacheKey("tide", "ja"),
			JSON.stringify([{ meaning: "潮" }]),
		);

		const events = await readEvents(await stream(base, newWord("tide")));
		await settle();

		expect(events.map((e) => e.type)).toEqual(["created", "done"]);
		expect(completionCalls()).toBe(0);
	});

	it("補完しない登録は created と done だけを返す", async () => {
		const events = await readEvents(
			await stream(base, {
				text: "tide",
				meanings: [{ meaning: "潮", slot: 1 }],
			}),
		);

		expect(events).toMatchObject([
			{ type: "created", completionStatus: "done" },
			{ type: "done", meanings: [{ meaning: "潮" }] },
		]);
		expect(completionCalls()).toBe(0);
	});

	it("途中で切断しても、最後まで生成して保存する", async () => {
		const { ai, release } = gatedAi();
		useAi(ai);

		const res = await stream(base, newWord("tide"));
		const reader = res.body!.getReader();
		const first = JSON.parse(new TextDecoder().decode((await reader.read()).value).slice(6));
		await reader.cancel();
		release();
		await settle();

		expect((await findWord(first.wordId))?.completionStatus).toBe("done");
		expect((await meaningsOf(first.wordId)).map((m) => m.meaning)).toEqual(["切断後に届いた意味"]);
		expect(queueSend).not.toHaveBeenCalled();
	});

	it("生成に失敗したらキューに回し、retrying を知らせる", async () => {
		useAi(failingAi);

		const events = await readEvents(await stream(base, newWord("tide")));
		await settle();

		expect(events).toMatchObject([
			{ type: "created" },
			{ type: "error", retrying: true },
		]);
		const created = events[0] as { wordId: string };
		expect(queueSend).toHaveBeenCalledWith(
			expect.objectContaining({ wordId: created.wordId, userId, wordSetId: setId }),
		);
		expect((await findWord(created.wordId))?.completionStatus).toBe("pending");
		// その場では作り直さない（再試行はキューが行う）
		expect(completionCalls()).toBe(1);
	});

	it("キューにも載せられなければ failed にする", async () => {
		useAi(failingAi);
		queueSend.mockRejectedValue(new Error("queue down"));

		const events = await readEvents(await stream(base, newWord("tide")));
		await settle();

		expect(events.at(-1)).toMatchObject({ type: "error", retrying: false });
		const created = events[0] as { wordId: string };
		expect((await findWord(created.wordId))?.completionStatus).toBe("failed");
	});
});

describe("POST /words (JSON)", () => {
	const create = async (body: unknown) => {
		const res = await send("POST", base, body);
		return (await res.json()) as { data: { id: string; completionStatus: string } };
	};

	it("pending で返し、キューを待たずに背後で補完する", async () => {
		const { data } = await create(newWord("serendipity"));
		expect(data.completionStatus).toBe("pending");
		await settle();

		expect((await findWord(data.id))?.completionStatus).toBe("done");
		expect(queueSend).not.toHaveBeenCalled();
	});

	it("背後の補完に失敗したらキューに回す", async () => {
		useAi(failingAi);

		const { data } = await create(newWord("tide"));
		await settle();

		expect(queueSend).toHaveBeenCalledWith(expect.objectContaining({ wordId: data.id }));
		expect((await findWord(data.id))?.completionStatus).toBe("pending");
	});

	it("言葉は200字、指示は500字まで", async () => {
		expect((await send("POST", base, newWord("a".repeat(201)))).status).toBe(400);
		expect(
			(await send("POST", base, newWord("a", { completionPrompt: "a".repeat(501) }))).status,
		).toBe(400);
		expect((await send("POST", base, newWord("a".repeat(200)))).status).toBe(201);
		await settle();
	});
});

describe("POST /words/:wordId/complete", () => {
	const insertPending = (updatedAt: Date) =>
		insertWords([
			{ id: "w1", text: "tide", meaning: "", completionStatus: "pending", updatedAt },
		]);

	it("SSE では created を送らず、partial と done を返す", async () => {
		await insertWords([{ id: "w1", text: "serendipity", completionStatus: "failed" }]);

		const events = await readEvents(await stream(`${base}/w1/complete`, { prompt: null }));
		await settle();

		expect(events[0].type).toBe("partial");
		expect(events.at(-1)?.type).toBe("done");
		expect((await findWord("w1"))?.completionStatus).toBe("done");
	});

	it("生成中の言葉は、重ねて実行しない", async () => {
		const { ai, release } = gatedAi();
		useAi(ai);
		const created = await stream(base, newWord("tide"));
		const reader = created.body!.getReader();
		const { wordId } = JSON.parse(
			new TextDecoder().decode((await reader.read()).value).slice(6),
		);

		const second = await readEvents(await stream(`${base}/${wordId}/complete`, {}));
		const json = await send("POST", `${base}/${wordId}/complete`, {});
		await reader.cancel();
		release();
		await settle();

		expect(second).toMatchObject([{ type: "error", retrying: true }]);
		expect(json.status).toBe(202);
		expect(completionCalls()).toBe(1);
		expect(queueSend).not.toHaveBeenCalled();
	});

	it("2分以上 pending のままの言葉は、もう一度実行できる", async () => {
		await insertPending(new Date(Date.now() - 3 * 60 * 1000));

		const res = await send("POST", `${base}/w1/complete`, {});
		await settle();

		expect(res.status).toBe(202);
		expect(completionCalls()).toBe(1);
		expect((await findWord("w1"))?.completionStatus).toBe("done");
	});

	it("pending になって間もない言葉は実行しない", async () => {
		await insertPending(new Date(Date.now() - 30 * 1000));

		await send("POST", `${base}/w1/complete`, {});
		await settle();

		expect(completionCalls()).toBe(0);
	});

	it("他人の言葉は 404", async () => {
		await insertWords([
			{ id: "other", text: "x", owner: { userId: otherUserId, wordSetId: otherSetId } },
		]);

		const res = await stream(`/sets/${otherSetId}/words/other/complete`, {});

		expect(res.status).toBe(404);
		expect(completionCalls()).toBe(0);
	});
});

describe("PUT /words/:wordId の埋め込み", () => {
	beforeEach(() => insertWords([{ id: "w1", text: "tide", meaning: "潮" }]));

	const put = async (text: string, meaning: string, locationLabel?: string) => {
		await send("PUT", `${base}/w1`, {
			text,
			locationLabel,
			meanings: [{ id: "w1-m1", meaning, slot: 1 }],
		});
		await settle();
		return db.query.wordEmbedding.findMany({ columns: { wordId: true } });
	};

	it("言葉も意味も変わらなければ作り直さない", async () => {
		expect(await put("tide", "潮", "海辺")).toHaveLength(0);
		expect(aiRun).not.toHaveBeenCalled();
	});

	it.each([
		["意味", "tide", "風潮"],
		["言葉", "tides", "潮"],
	])("%sが変わったら作り直す", async (_, text, meaning) => {
		expect(await put(text, meaning)).toHaveLength(1);
		await db.delete(wordEmbedding);
	});
});

describe("GET /words", () => {
	type Page = { items: Array<{ id: string; text: string }>; nextCursor: string | null };
	const list = async (query = "", path = base) => {
		const res = await send("GET", `${path}${query}`);
		return (await res.json()) as Page;
	};
	const ids = (page: Page) => page.items.map((item) => item.id);

	it("同じ時刻の言葉があっても、漏れも重複もなく続きを読める", async () => {
		const sameTime = new Date("2026-03-01T00:00:00Z");
		await insertWords([
			{ id: "a", text: "1", createdAt: sameTime },
			{ id: "b", text: "2", createdAt: sameTime },
			{ id: "c", text: "3", createdAt: sameTime },
			{ id: "d", text: "4", createdAt: new Date("2026-03-02T00:00:00Z") },
			{ id: "e", text: "5", createdAt: new Date("2026-02-28T00:00:00Z") },
		]);

		const seen: string[] = [];
		let cursor = "";
		for (let i = 0; i < 5; i++) {
			const page = await list(`?limit=2${cursor}`);
			seen.push(...ids(page));
			if (!page.nextCursor) break;
			cursor = `&cursor=${page.nextCursor}`;
		}

		expect(seen).toEqual(["d", "c", "b", "a", "e"]);
		// ちょうど最後まで読み切ったページは、続きを示さない
		expect((await list("?limit=5")).nextCursor).toBeNull();
	});

	it("言葉と意味の両方を日本語で検索できる", async () => {
		await insertWords([
			{ id: "a", text: "木漏れ日", meaning: "葉の間から差す光" },
			{ id: "b", text: "petrichor", meaning: "雨の匂い" },
			{ id: "c", text: "黄昏", meaning: "夕暮れ" },
		]);

		expect(ids(await list(`?q=${encodeURIComponent("漏れ")}`))).toEqual(["a"]);
		expect(ids(await list(`?q=${encodeURIComponent("匂い")}`))).toEqual(["b"]);
		// 濁点が分かれた形で入力されても見つかる
		expect(ids(await list(`?q=${encodeURIComponent("夕暮れ".normalize("NFD"))}`))).toEqual(["c"]);
	});

	it("% _ \\ はそのままの文字として探す", async () => {
		await insertWords([
			{ id: "a", text: "100%" },
			{ id: "b", text: "snake_case" },
			{ id: "c", text: "back\\slash" },
			{ id: "d", text: "plain", meaning: "割合は50%" },
		]);

		expect(ids(await list(`?q=${encodeURIComponent("%")}`)).sort()).toEqual(["a", "d"]);
		expect(ids(await list("?q=_"))).toEqual(["b"]);
		expect(ids(await list(`?q=${encodeURIComponent("\\")}`))).toEqual(["c"]);
		// 言葉だけを探す検索でも同じ
		const searched = await send("GET", `${base}/search?q=${encodeURIComponent("%")}`);
		expect(await searched.json()).toMatchObject([{ id: "a" }]);
	});

	it("覚えたかどうかで絞り、条件はカーソルと組み合わせられる", async () => {
		await insertWords([
			{ id: "a", text: "a", isMastered: true, createdAt: new Date("2026-01-01") },
			{ id: "b", text: "b", createdAt: new Date("2026-01-02") },
			{ id: "c", text: "c", isMastered: true, createdAt: new Date("2026-01-03") },
		]);

		const first = await list("?filter=mastered&limit=1");
		expect(ids(first)).toEqual(["c"]);
		expect(ids(await list(`?filter=mastered&limit=1&cursor=${first.nextCursor}`))).toEqual(["a"]);
		expect(ids(await list("?filter=unmastered"))).toEqual(["b"]);
	});

	it("他人のセットは何も返さない", async () => {
		await insertWords([
			{ id: "other", text: "secret", meaning: "秘密", owner: { userId: otherUserId, wordSetId: otherSetId } },
		]);
		const path = `/sets/${otherSetId}/words`;

		expect(await list("", path)).toEqual({ items: [], nextCursor: null });
		expect(await list("?q=secret", path)).toEqual({ items: [], nextCursor: null });
		expect(await (await send("GET", `${path}/texts`)).json()).toEqual({ items: [] });
		expect(await (await send("GET", `${path}/lookup?text=secret`)).json()).toEqual({
			existing: null,
			suggestion: null,
		});
	});

	it("読めないカーソルと上限を超える件数は 400", async () => {
		expect((await send("GET", `${base}?cursor=!!!`)).status).toBe(400);
		expect((await send("GET", `${base}?limit=101`)).status).toBe(400);
	});

	it("texts は言葉だけを新しい順に返す", async () => {
		await insertWords([
			{ id: "a", text: "古い", createdAt: new Date("2026-01-01") },
			{ id: "b", text: "新しい", createdAt: new Date("2026-01-02"), isMastered: true },
		]);

		expect(await (await send("GET", `${base}/texts`)).json()).toEqual({
			items: [
				{ id: "b", text: "新しい", isMastered: true },
				{ id: "a", text: "古い", isMastered: false },
			],
		});
	});
});

describe("GET /words/lookup", () => {
	const lookup = async (text: string) =>
		(await send("GET", `${base}/lookup?text=${encodeURIComponent(text)}`)).json();

	it("前後の空白・正規化の形・大文字小文字が違っても、同じ言葉を見つける", async () => {
		await insertWords([
			{ id: "a", text: "　Serendipity " },
			{ id: "b", text: "Éclair" },
			{ id: "c", text: "がくぶち" },
		]);

		expect(await lookup(" serendipity")).toMatchObject({ existing: { id: "a" } });
		expect(await lookup("éclair")).toMatchObject({ existing: { id: "b" } });
		expect(await lookup("がくぶち".normalize("NFD"))).toMatchObject({ existing: { id: "c" } });
		expect(await lookup("serendip")).toMatchObject({ existing: null });
	});

	it("候補は共有キャッシュからだけ返し、AI は呼ばない", async () => {
		await env.MEANING_CACHE.put(meaningCacheKey("tide", "ja"), JSON.stringify([{ meaning: "潮" }]));

		expect(await lookup("tide")).toEqual({ existing: null, suggestion: [{ meaning: "潮" }] });
		expect(await lookup("unknown")).toEqual({ existing: null, suggestion: null });
		expect(await lookup("   ")).toEqual({ existing: null, suggestion: null });
		expect(aiRun).not.toHaveBeenCalled();
	});
});
