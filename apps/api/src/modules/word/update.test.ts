import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reviewLog, reviewState, user, word, wordMeaning, wordSet } from "../../db";
import { createTestDb } from "../../test/helpers";
import { createTestContext, type TestContext } from "../../test/setup";
import { saveReview } from "../study/repository";
import { updateWord } from "./service";

// ===========================================================================
// 言葉の編集と学習記録
// 意味の ID には review_state / review_log / is_remembered がぶら下がっている。
// 編集で ID を作り直すと、誤字を直しただけで学習記録が消えるため、ID を保つこと。
// ===========================================================================

let ctx: TestContext & { _applyMigrations: () => Promise<void> };
let db: ReturnType<typeof createTestDb>;

const userId = "update-user";
const otherUserId = "update-other-user";
const setId = "update-set";
const otherSetId = "update-other-set";
const wordId = "update-word";
const otherWordId = "update-other-word";
const meaning1 = "update-meaning-1";
const meaning2 = "update-meaning-2";
const reviewedAt = new Date("2026-03-10T09:00:00.000Z");

const meaningsOf = (targetWordId: string) =>
	db.query.wordMeaning.findMany({
		where: eq(wordMeaning.wordId, targetWordId),
		orderBy: (m, { asc }) => [asc(m.slot)],
	});

beforeAll(async () => {
	ctx = createTestContext() as TestContext & {
		_applyMigrations: () => Promise<void>;
	};
	await ctx._applyMigrations();
	db = createTestDb(ctx);

	await db.insert(user).values([
		{ id: userId, name: "Update User", email: "update@example.com" },
		{ id: otherUserId, name: "Other User", email: "update-other@example.com" },
	]);
	await db.insert(wordSet).values([
		{ id: setId, userId, name: "Update Set" },
		{ id: otherSetId, userId: otherUserId, name: "Other Set" },
	]);
	await db.insert(word).values([
		{ id: wordId, userId, wordSetId: setId, text: "tide", isMastered: true },
		{ id: otherWordId, userId: otherUserId, wordSetId: otherSetId, text: "other" },
	]);
	await db.insert(wordMeaning).values([
		{ id: meaning1, wordId, meaning: "しお", slot: 1, isRemembered: true },
		{ id: meaning2, wordId, meaning: "風潮", slot: 2, isRemembered: true },
		{ id: "update-other-meaning", wordId: otherWordId, meaning: "他人の意味", slot: 1 },
	]);
	// 意味1を一度正解した状態にする（review_state と review_log ができる）
	await saveReview(db, {
		logId: "update-log-1",
		wordId,
		meaningId: meaning1,
		mode: "quiz",
		result: "correct",
		reviewedAt,
	});
});

afterAll(() => {
	ctx.cleanup();
});

describe("updateWord", () => {
	it("意味の文面を直しても、ID・覚えた状態・復習の予定・履歴が残る", async () => {
		const found = await updateWord(db, userId, setId, wordId, { text: "tide" }, [
			{ meaning: "潮", slot: 1 },
			{ meaning: "風潮", slot: 2 },
		]);
		expect(found).toBe(true);

		const meanings = await meaningsOf(wordId);
		expect(meanings.map((m) => m.id)).toEqual([meaning1, meaning2]);
		expect(meanings[0].meaning).toBe("潮");
		expect(meanings[0].isRemembered).toBe(true);

		const state = await db.query.reviewState.findFirst({
			where: eq(reviewState.meaningId, meaning1),
		});
		expect(state?.intervalDays).toBe(1);
		expect(state?.nextReviewAt).not.toBeNull();

		const logs = await db.query.reviewLog.findMany({
			where: eq(reviewLog.meaningId, meaning1),
		});
		expect(logs).toHaveLength(1);

		const saved = await db.query.word.findFirst({ where: eq(word.id, wordId) });
		expect(saved?.isMastered).toBe(true);
	});

	it("意味を足すと、その意味だけ新しく作られ、習得済みが外れる", async () => {
		await updateWord(db, userId, setId, wordId, { text: "tide" }, [
			{ meaning: "潮", slot: 1 },
			{ meaning: "風潮", slot: 2 },
			{ meaning: "潮流", slot: 3 },
		]);

		const meanings = await meaningsOf(wordId);
		expect(meanings).toHaveLength(3);
		expect(meanings.slice(0, 2).map((m) => m.id)).toEqual([meaning1, meaning2]);
		expect(meanings[2].isRemembered).toBe(false);

		const saved = await db.query.word.findFirst({ where: eq(word.id, wordId) });
		expect(saved?.isMastered).toBe(false);
	});

	it("意味を減らすと、消した意味の記録だけが消える", async () => {
		await updateWord(db, userId, setId, wordId, { text: "tide" }, [
			{ meaning: "潮", slot: 1 },
		]);

		const meanings = await meaningsOf(wordId);
		expect(meanings.map((m) => m.id)).toEqual([meaning1]);

		const state = await db.query.reviewState.findFirst({
			where: eq(reviewState.meaningId, meaning1),
		});
		expect(state).toBeDefined();

		const saved = await db.query.word.findFirst({ where: eq(word.id, wordId) });
		expect(saved?.isMastered).toBe(true);
	});

	it("他のユーザーの言葉は、意味も含めて書き換えられない", async () => {
		const found = await updateWord(db, userId, setId, otherWordId, { text: "hacked" }, [
			{ meaning: "書き換えた", slot: 1 },
		]);
		expect(found).toBe(false);

		const meanings = await meaningsOf(otherWordId);
		expect(meanings.map((m) => m.meaning)).toEqual(["他人の意味"]);
		const saved = await db.query.word.findFirst({ where: eq(word.id, otherWordId) });
		expect(saved?.text).toBe("other");
	});
});
