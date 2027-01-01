import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reviewState, user, word, wordMeaning, wordSet } from "../../db";
import { createTestDb } from "../../test/helpers";
import { createTestContext, type TestContext } from "../../test/setup";
import {
	findCardDeckWordIds,
	findCardWordsByIds,
} from "../cards/repository";
import { generateQuiz } from "../quiz/service";
import { countDueWords, countSetReview, findTargetWordIds } from "./repository";

// ===========================================================================
// 出題順（P4-4 / P4-5）
// 未着手（登録順）→ 次回出題日が早い順 → 直近に覚えていた言葉、の順に並ぶこと。
// クイズ・カード・出題対象の取得が同じ並びになることを確認する。
// ===========================================================================

let ctx: TestContext & { _applyMigrations: () => Promise<void> };
let db: ReturnType<typeof createTestDb>;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const now = new Date("2026-03-10T09:00:00.000Z");
const fromNow = (ms: number) => new Date(now.getTime() + ms);

const userId = "order-user";
const otherUserId = "order-other-user";
const setId = "order-set";
const otherSetId = "order-other-set";

// 登録順は「解いたことのある言葉 → 未着手の言葉」にして、登録順のままではないことを確かめる。
const words = {
	late: "order-word-late", // 次回 10 日後
	overdue: "order-word-overdue", // 次回 2 日前（期限切れ）
	justRemembered: "order-word-just-remembered", // 1 時間前に正解。次回 1 日後
	justForgotten: "order-word-just-forgotten", // 1 時間前に忘れた。次回 1 日後
	multi: "order-word-multi", // 意味2件（20 日後と 3 日後）
	noMeaning: "order-word-no-meaning", // 意味なし
	new1: "order-word-new-1", // 未着手
	new2: "order-word-new-2", // 未着手
};
const multiLateMeaningId = "order-meaning-multi-late";
const multiEarlyMeaningId = "order-meaning-multi-early";

const expectedOrder = [
	words.overdue,
	words.new1,
	words.new2,
	words.justForgotten,
	words.multi,
	words.late,
	words.justRemembered,
];

beforeAll(async () => {
	ctx = createTestContext() as TestContext & {
		_applyMigrations: () => Promise<void>;
	};
	await ctx._applyMigrations();
	db = createTestDb(ctx);

	await db.insert(user).values([
		{ id: userId, name: "Order User", email: "order@example.com" },
		{ id: otherUserId, name: "Other User", email: "order-other@example.com" },
	]);
	await db.insert(wordSet).values([
		{ id: setId, userId, name: "Order Set" },
		{ id: otherSetId, userId: otherUserId, name: "Other Set" },
	]);

	const base = new Date("2026-01-01T00:00:00.000Z").getTime();
	const texts = ["late", "overdue", "remembered", "forgotten", "multi", "empty", "newone", "newtwo"];
	await db.insert(word).values([
		...Object.values(words).map((id, index) => ({
			id,
			userId,
			wordSetId: setId,
			text: texts[index],
			createdAt: new Date(base + index * 1000),
		})),
		{ id: "order-other-word", userId: otherUserId, wordSetId: otherSetId, text: "other" },
	]);

	const meaningOf = (wordId: string) => `${wordId}-meaning`;
	await db.insert(wordMeaning).values([
		{ id: meaningOf(words.late), wordId: words.late, meaning: "遅い", slot: 1 },
		{ id: meaningOf(words.overdue), wordId: words.overdue, meaning: "期限切れ", slot: 1 },
		{ id: meaningOf(words.justRemembered), wordId: words.justRemembered, meaning: "覚えた", slot: 1 },
		{ id: meaningOf(words.justForgotten), wordId: words.justForgotten, meaning: "忘れた", slot: 1 },
		{ id: multiLateMeaningId, wordId: words.multi, meaning: "複数その一", slot: 1 },
		{ id: multiEarlyMeaningId, wordId: words.multi, meaning: "複数その二", slot: 2 },
		{ id: meaningOf(words.new1), wordId: words.new1, meaning: "新しい一", slot: 1 },
		{ id: meaningOf(words.new2), wordId: words.new2, meaning: "新しい二", slot: 1 },
		{ id: "order-other-meaning", wordId: "order-other-word", meaning: "他人", slot: 1 },
	]);

	const longAgo = fromNow(-30 * DAY_MS);
	await db.insert(reviewState).values([
		{ meaningId: meaningOf(words.late), nextReviewAt: fromNow(10 * DAY_MS), intervalDays: 15, rememberedAt: fromNow(-5 * DAY_MS) },
		{ meaningId: meaningOf(words.overdue), nextReviewAt: fromNow(-2 * DAY_MS), intervalDays: 6, rememberedAt: longAgo },
		{ meaningId: meaningOf(words.justRemembered), nextReviewAt: fromNow(DAY_MS - HOUR_MS), intervalDays: 1, rememberedAt: fromNow(-HOUR_MS) },
		{ meaningId: meaningOf(words.justForgotten), nextReviewAt: fromNow(DAY_MS - HOUR_MS), intervalDays: 1, rememberedAt: null },
		{ meaningId: multiLateMeaningId, nextReviewAt: fromNow(20 * DAY_MS), intervalDays: 38, rememberedAt: longAgo },
		{ meaningId: multiEarlyMeaningId, nextReviewAt: fromNow(3 * DAY_MS), intervalDays: 6, rememberedAt: longAgo },
		// 他人の期限切れ（件数に混ざらないことの確認用）
		{ meaningId: "order-other-meaning", nextReviewAt: fromNow(-DAY_MS), intervalDays: 1, rememberedAt: longAgo },
	]);
});

afterAll(() => {
	ctx.cleanup();
});

describe("出題順", () => {
	it("出題対象: 期限が来た言葉 → 未着手 → 次回出題日が早い順 → 直近に覚えていた言葉", async () => {
		const ids = await findTargetWordIds(db, userId, setId, "all", now);
		// 意味を持たない言葉は未着手として、登録順で未着手の先頭に入る
		const [overdue, ...rest] = expectedOrder;
		expect(ids).toEqual([overdue, words.noMeaning, ...rest]);
	});

	it("カード: 同じ順で、意味を持たない言葉は含めない", async () => {
		const wordIds = await findCardDeckWordIds(db, userId, setId, "all", now);
		expect(wordIds).toEqual(expectedOrder);
	});

	it("カード: 中身は渡した ID の順で返る", async () => {
		const wordIds = expectedOrder.slice(0, 3).reverse();
		const deck = await findCardWordsByIds(db, userId, setId, wordIds);
		expect(deck.map((card) => card.id)).toEqual(wordIds);
	});

	it("クイズ: 同じ順で出題し、意味が複数ある言葉は次回出題日が早い意味を出す", async () => {
		const quiz = await generateQuiz(
			db,
			{ userId, wordSetId: setId, scope: "all", direction: "wordToMeaning", count: 10 },
			Math.random,
			now,
		);
		expect(quiz.questions.map((question) => question.wordId)).toEqual(expectedOrder);
		const multiQuestion = quiz.questions.find((question) => question.wordId === words.multi);
		expect(multiQuestion?.meaningId).toBe(multiEarlyMeaningId);
	});

	it("直近の正解から 12 時間を過ぎると、次回出題日の順に戻る", async () => {
		const later = fromNow(12 * HOUR_MS);
		const ids = await findTargetWordIds(db, userId, setId, "all", later);
		// justRemembered と justForgotten は次回出題日が同じなので、登録順で並ぶ
		expect(ids).toEqual([
			words.overdue,
			words.noMeaning,
			words.new1,
			words.new2,
			words.justRemembered,
			words.justForgotten,
			words.multi,
			words.late,
		]);
	});

	it("他のユーザーの言葉は混ざらない", async () => {
		expect(await findTargetWordIds(db, userId, otherSetId, "all", now)).toEqual([]);
	});
});

describe("期限が来ている言葉の数", () => {
	it("次回出題日が現在以前の言葉だけを、自分の分だけ数える", async () => {
		expect(await countDueWords(db, userId, now)).toBe(1);
	});

	it("時間が進むと、期限が来た言葉が増える（言葉単位で数える）", async () => {
		// 25 日後: late / overdue / justRemembered / justForgotten / multi(2件とも期限切れ) の 5 語
		expect(await countDueWords(db, userId, fromNow(25 * DAY_MS))).toBe(5);
	});

	it("セットの中の数は、期限が来た言葉と一度も解いていない言葉を分けて数える", async () => {
		// 未着手は意味のある new1 と new2 だけ
		expect(await countSetReview(db, userId, setId, now)).toEqual({ dueWords: 1, newWords: 2 });
		expect(await countSetReview(db, userId, otherSetId, now)).toEqual({ dueWords: 0, newWords: 0 });
	});

	it("一度も解いていなければ 0", async () => {
		expect(await countDueWords(db, userId, fromNow(-30 * DAY_MS))).toBe(0);
	});
});
