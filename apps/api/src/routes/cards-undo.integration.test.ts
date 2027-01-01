import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	reviewLog,
	reviewState,
	user,
	word,
	wordMeaning,
	wordSet,
} from "../db";
import { saveReview } from "../modules/study/repository";
import {
	createStudyTestApp,
	createTestDb,
	requestJson,
	signUpAndGetSession,
} from "../test/helpers";
import { createTestContext, type TestContext } from "../test/setup";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

// ===========================================================================
// 単語帳の取り消し（POST /cards/:setId/undo）
// ===========================================================================

let ctx: TestContext & { _applyMigrations: () => Promise<void> };
let app: ReturnType<typeof createStudyTestApp>;
let db: ReturnType<typeof createTestDb>;
let cookie: string;
let myUserId: string;

const setId = "undo-set";
const wordId = "undo-word";
const meaningIds = ["undo-meaning-1", "undo-meaning-2"];
const otherUserId = "undo-other-user";

beforeAll(async () => {
	ctx = createTestContext() as TestContext & {
		_applyMigrations: () => Promise<void>;
	};
	await ctx._applyMigrations();
	app = createStudyTestApp(ctx);
	db = createTestDb(ctx);

	cookie = (await signUpAndGetSession(app)).cookie;
	const me = await db.query.user.findFirst({
		where: eq(user.email, "test@example.com"),
	});
	myUserId = me!.id;

	await db.insert(user).values({
		id: otherUserId,
		name: "Other",
		email: "undo-other@example.com",
	});
});

afterAll(() => {
	ctx.cleanup();
});

beforeEach(async () => {
	await db.delete(wordSet);
	await db.insert(wordSet).values([
		{ id: setId, userId: myUserId, name: "Undo Set" },
		{ id: "undo-other-set", userId: otherUserId, name: "Other Set" },
	]);
	await db.insert(word).values([
		{ id: wordId, userId: myUserId, wordSetId: setId, text: "ephemeral" },
		{ id: "undo-other-word", userId: otherUserId, wordSetId: "undo-other-set", text: "x" },
	]);
	await db.insert(wordMeaning).values([
		{ id: meaningIds[0], wordId, meaning: "短命な", slot: 1 },
		{ id: meaningIds[1], wordId, meaning: "はかない", slot: 2 },
		{ id: "undo-other-meaning", wordId: "undo-other-word", meaning: "他人", slot: 1 },
	]);
});

const swipe = async (remembered: boolean): Promise<string[]> => {
	const res = await requestJson(app, "POST", `/api/v1/cards/${setId}/swipe`, cookie, {
		wordId,
		remembered,
	});
	expect(res.status).toBe(201);
	return ((await res.json()) as Json).reviewLogIds;
};

const undo = (reviewLogIds: string[], targetSetId = setId, session = cookie) =>
	requestJson(app, "POST", `/api/v1/cards/${targetSetId}/undo`, session, {
		reviewLogIds,
	});

// 取り消しで戻るべき学習状態の全部
const snapshot = async () => {
	const meanings = await db.query.wordMeaning.findMany({
		where: eq(wordMeaning.wordId, wordId),
		orderBy: [asc(wordMeaning.slot)],
		columns: { id: true, isRemembered: true },
		with: {
			reviewState: {
				columns: {
					nextReviewAt: true,
					intervalDays: true,
					easeFactor: true,
					rememberedAt: true,
				},
			},
		},
	});
	const target = await db.query.word.findFirst({
		where: eq(word.id, wordId),
		columns: { isMastered: true, lastReviewedAt: true },
	});
	const logs = await db
		.select({ id: reviewLog.id })
		.from(reviewLog)
		.where(eq(reviewLog.wordId, wordId));
	return { meanings, word: target, logs: logs.map((log) => log.id).sort() };
};

describe("POST /api/v1/cards/:setId/undo", () => {
	it("最初のスワイプを取り消すと、未学習の状態に戻る", async () => {
		const before = await snapshot();
		const logIds = await swipe(true);

		const res = await undo(logIds);

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ success: true, wordId, isMastered: false });
		expect(await snapshot()).toEqual(before);
		expect(await db.select().from(reviewState)).toHaveLength(0);
	});

	it("何回分でも新しい順に取り消して、各時点の状態に戻れる", async () => {
		const states = [await snapshot()];
		const swipes: string[][] = [];
		for (const remembered of [true, false, true]) {
			swipes.push(await swipe(remembered));
			states.push(await snapshot());
		}

		for (let index = swipes.length - 1; index >= 0; index--) {
			const res = await undo(swipes[index]);
			expect(res.status).toBe(200);
			expect(((await res.json()) as Json).isMastered).toBe(
				states[index].word!.isMastered,
			);
			expect(await snapshot()).toEqual(states[index]);
		}
	});

	it("後から別のスワイプがあれば409で、何も変えない", async () => {
		const first = await swipe(true);
		await swipe(false);
		const before = await snapshot();

		const res = await undo(first);

		expect(res.status).toBe(409);
		expect(await snapshot()).toEqual(before);
	});

	it("後からクイズで答えていれば409", async () => {
		const logIds = await swipe(true);
		await saveReview(db, {
			logId: "undo-quiz-log",
			wordId,
			meaningId: meaningIds[0],
			mode: "quiz",
			result: "correct",
		});

		expect((await undo(logIds)).status).toBe(409);
	});

	it("スワイプ1回分の一部だけは取り消せない", async () => {
		const [first, second] = await swipe(true);
		const before = await snapshot();

		expect((await undo([first])).status).toBe(409);
		expect((await undo([second])).status).toBe(409);
		expect(await snapshot()).toEqual(before);
	});

	it("複数回分はまとめて取り消せない", async () => {
		const first = await swipe(true);
		const second = await swipe(false);

		expect((await undo([...first, second[0]])).status).toBe(409);
	});

	it("戻し方を持たない記録（クイズなど）は409", async () => {
		await saveReview(db, {
			logId: "undo-quiz-only",
			wordId,
			meaningId: meaningIds[0],
			mode: "quiz",
			result: "wrong",
		});

		expect((await undo(["undo-quiz-only"])).status).toBe(409);
	});

	it("存在しない記録は404", async () => {
		expect((await undo(["missing-log"])).status).toBe(404);
	});

	it("二重に取り消すと404", async () => {
		const logIds = await swipe(true);
		expect((await undo(logIds)).status).toBe(200);
		expect((await undo(logIds)).status).toBe(404);
	});

	it("同時に取り消しても戻るのは1回だけ", async () => {
		await swipe(true);
		const logIds = await swipe(false);

		const results = await Promise.allSettled([undo(logIds), undo(logIds)]);

		const succeeded = results.filter(
			(r) => r.status === "fulfilled" && r.value.status === 200,
		);
		expect(succeeded).toHaveLength(1);
	});

	it("他人の記録は404で、残る", async () => {
		await saveReview(db, {
			logId: "undo-other-log",
			wordId: "undo-other-word",
			meaningId: "undo-other-meaning",
			mode: "flashcard",
			result: "known",
		});

		expect((await undo(["undo-other-log"])).status).toBe(404);
		expect((await undo(["undo-other-log"], "undo-other-set")).status).toBe(404);
		expect(
			await db.query.reviewLog.findFirst({ where: eq(reviewLog.id, "undo-other-log") }),
		).toBeDefined();
	});

	it("別のセットを指定すると404", async () => {
		const logIds = await swipe(true);
		expect((await undo(logIds, "undo-other-set")).status).toBe(404);
	});

	it("未認証は401、空や多すぎる指定は400", async () => {
		expect((await undo(["a"], setId, "")).status).toBe(401);
		expect((await undo([])).status).toBe(400);
		expect((await undo(["1", "2", "3", "4", "5", "6"])).status).toBe(400);
	});
});
