import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reviewLog, reviewState, user, word, wordMeaning, wordSet } from "../../db";
import { createTestDb } from "../../test/helpers";
import { createTestContext, type TestContext } from "../../test/setup";
import { saveReview } from "./repository";

// ===========================================================================
// レビュー記録時のスケジュール更新（P4-2）
// 計算そのものは spaced-repetition.test.ts で確認済み。ここでは
// 「DB の今の状態を読んで計算し、結果が review_state に保存される」ことを確認する。
// ===========================================================================

let ctx: TestContext & { _applyMigrations: () => Promise<void> };
let db: ReturnType<typeof createTestDb>;

const DAY_MS = 24 * 60 * 60 * 1000;
const start = new Date("2026-01-01T09:00:00.000Z");
const daysAfter = (days: number) => new Date(start.getTime() + days * DAY_MS);

const userId = "schedule-user";
const setId = "schedule-set";
const wordId = "schedule-word";
// 順に正解していく意味
const meaningId = "schedule-meaning";
// P4 より前の最小実装が残した状態（reps だけ増えていて、間隔と次回出題日が無い）
const legacyMeaningId = "schedule-meaning-legacy";

let logSeq = 0;
const review = (
	targetMeaningId: string,
	result: "correct" | "wrong",
	reviewedAt: Date,
) =>
	saveReview(db, {
		logId: `schedule-log-${++logSeq}`,
		wordId,
		meaningId: targetMeaningId,
		mode: "quiz",
		result,
		reviewedAt,
	});

const findState = (targetMeaningId: string) =>
	db.query.reviewState.findFirst({
		where: eq(reviewState.meaningId, targetMeaningId),
	});

beforeAll(async () => {
	ctx = createTestContext() as TestContext & {
		_applyMigrations: () => Promise<void>;
	};
	await ctx._applyMigrations();
	db = createTestDb(ctx);

	await db
		.insert(user)
		.values({ id: userId, name: "Schedule User", email: "schedule@example.com" });
	await db.insert(wordSet).values({ id: setId, userId, name: "Schedule Set" });
	await db.insert(word).values({ id: wordId, userId, wordSetId: setId, text: "tide" });
	await db.insert(wordMeaning).values([
		{ id: meaningId, wordId, meaning: "潮", slot: 1 },
		{ id: legacyMeaningId, wordId, meaning: "流れ", slot: 2 },
	]);
	await db.insert(reviewState).values({ meaningId: legacyMeaningId, reps: 5, lapses: 2 });
});

afterAll(() => {
	ctx.cleanup();
});

describe("saveReview のスケジュール更新", () => {
	it("初めての正解で、1 日後の次回出題日が保存される", async () => {
		const returned = await review(meaningId, "correct", start);

		expect(returned.intervalDays).toBe(1);
		expect(returned.nextReviewAt).toEqual(daysAfter(1));

		const saved = await findState(meaningId);
		expect(saved).toMatchObject({
			nextReviewAt: daysAfter(1),
			intervalDays: 1,
			easeFactor: 2.5,
			reps: 1,
			lapses: 0,
			rememberedAt: start,
		});
	});

	it("直後にもう一度正解しても予定は進まないが、履歴には残る", async () => {
		const soon = new Date(start.getTime() + 60 * 1000);
		const returned = await review(meaningId, "correct", soon);

		expect(returned.intervalDays).toBe(1);
		expect(returned.nextReviewAt).toEqual(daysAfter(1));
		expect(returned.reps).toBe(1);
		// 予定は変わらなくても、正解した時刻は更新される（出題順の判定に使う）
		expect(returned.rememberedAt).toEqual(soon);

		const logs = await db.query.reviewLog.findMany({
			where: eq(reviewLog.meaningId, meaningId),
		});
		expect(logs).toHaveLength(2);
	});

	it("翌日の正解で、保存済みの状態から続けて 6 日後に延びる", async () => {
		const returned = await review(meaningId, "correct", daysAfter(1));

		expect(returned.intervalDays).toBe(6);
		expect(returned.nextReviewAt).toEqual(daysAfter(1 + 6));
		expect(returned.reps).toBe(2);
	});

	it("誤答で間隔が 1 日に戻り、係数が下がって保存される", async () => {
		const reviewedAt = daysAfter(7);
		await review(meaningId, "wrong", reviewedAt);

		const saved = await findState(meaningId);
		expect(saved).toMatchObject({
			nextReviewAt: new Date(reviewedAt.getTime() + DAY_MS),
			intervalDays: 1,
			easeFactor: 2.3,
			reps: 0,
			lapses: 1,
			rememberedAt: null,
		});
	});

	it("レビューした時刻が word.lastReviewedAt と履歴に入る", async () => {
		const reviewedAt = daysAfter(7);
		const savedWord = await db.query.word.findFirst({ where: eq(word.id, wordId) });
		expect(savedWord?.lastReviewedAt).toEqual(reviewedAt);

		const logs = await db.query.reviewLog.findMany({
			where: eq(reviewLog.meaningId, meaningId),
		});
		expect(logs.map((log) => log.reviewedAt.getTime())).toContain(
			reviewedAt.getTime(),
		);
	});

	it("P4 より前の状態は、正解で 1 日後から始まり回数を引き継ぐ", async () => {
		const returned = await review(legacyMeaningId, "correct", start);

		expect(returned).toMatchObject({
			nextReviewAt: daysAfter(1),
			intervalDays: 1,
			reps: 6,
			lapses: 2,
		});
	});
});
