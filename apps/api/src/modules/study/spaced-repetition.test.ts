import { describe, expect, it } from "vitest";
import {
	DEFAULT_SPACED_REPETITION_CONFIG,
	initialReviewSchedule,
	scheduleNextReview,
	type ReviewSchedule,
} from "./spaced-repetition";

// ===========================================================================
// 間隔反復アルゴリズム（P4-1）
// DB を使わない純粋関数のテスト。初回 / 連続正解 / 忘却 の境界を確認する。
// ===========================================================================

const DAY_MS = 24 * 60 * 60 * 1000;
const start = new Date("2026-01-01T09:00:00.000Z");
const daysAfter = (from: Date, days: number) =>
	new Date(from.getTime() + days * DAY_MS);

// 予定どおり（次回出題日ちょうど）に覚えていた、を count 回くり返した状態を作る。
const rememberOnSchedule = (count: number) => {
	let schedule = initialReviewSchedule();
	let now = start;
	for (let i = 0; i < count; i++) {
		schedule = scheduleNextReview(schedule, true, now);
		now = schedule.nextReviewAt!;
	}
	return schedule;
};

describe("初回のレビュー", () => {
	it("初期状態は未スケジュールで、係数は既定値", () => {
		expect(initialReviewSchedule()).toEqual({
			nextReviewAt: null,
			intervalDays: 0,
			easeFactor: 2.5,
		});
	});

	it("覚えていたら 1 日後に出題する", () => {
		const next = scheduleNextReview(initialReviewSchedule(), true, start);
		expect(next).toEqual({
			nextReviewAt: daysAfter(start, 1),
			intervalDays: 1,
			easeFactor: 2.5,
		});
	});

	it("忘れていたら 1 日後に出題し、係数を下げる", () => {
		const next = scheduleNextReview(initialReviewSchedule(), false, start);
		expect(next).toEqual({
			nextReviewAt: daysAfter(start, 1),
			intervalDays: 1,
			easeFactor: 2.3,
		});
	});

	it("渡した状態を書き換えない", () => {
		const current = initialReviewSchedule();
		scheduleNextReview(current, true, start);
		expect(current).toEqual(initialReviewSchedule());
	});
});

describe("連続して覚えていた場合", () => {
	it("間隔が 1 → 3 → 8 → 20 日と延びる", () => {
		expect(rememberOnSchedule(1).intervalDays).toBe(1);
		expect(rememberOnSchedule(2).intervalDays).toBe(3);
		expect(rememberOnSchedule(3).intervalDays).toBe(8);
		expect(rememberOnSchedule(4).intervalDays).toBe(20);
	});

	it("覚えていても係数は変わらない", () => {
		const schedule = rememberOnSchedule(4);
		expect(schedule.easeFactor).toBe(2.5);
	});

	it("次回出題日は、レビューした時刻から間隔の日数だけ先になる", () => {
		const second = rememberOnSchedule(2);
		// 1回目は start、2回目はその 1 日後にレビューしている
		expect(second.nextReviewAt).toEqual(daysAfter(start, 1 + 3));
	});

	it("予定より遅れてレビューしても、レビューした時刻から数える", () => {
		const first = rememberOnSchedule(1);
		const lateReviewAt = daysAfter(start, 10);
		const next = scheduleNextReview(first, true, lateReviewAt);
		expect(next.intervalDays).toBe(3);
		expect(next.nextReviewAt).toEqual(daysAfter(lateReviewAt, 3));
	});

	it("間隔は上限（365 日）を超えない", () => {
		const long: ReviewSchedule = {
			nextReviewAt: start,
			intervalDays: 300,
			easeFactor: 2.5,
		};
		expect(scheduleNextReview(long, true, start).intervalDays).toBe(365);
	});

	it("上限に達していても、期限どおりの正解で次回出題日は今から数え直す", () => {
		const capped: ReviewSchedule = {
			nextReviewAt: start,
			intervalDays: 365,
			easeFactor: 2.5,
		};
		const reviewedAt = daysAfter(start, 2);
		const next = scheduleNextReview(capped, true, reviewedAt);
		expect(next.intervalDays).toBe(365);
		// 数え直さないと、期限切れのまま残り続ける
		expect(next.nextReviewAt).toEqual(daysAfter(reviewedAt, 365));
	});

	it("係数が下限でも、間隔は必ず 1 日以上延びる", () => {
		const config = { ...DEFAULT_SPACED_REPETITION_CONFIG, minEaseFactor: 1 };
		const flat: ReviewSchedule = {
			nextReviewAt: start,
			intervalDays: 10,
			easeFactor: 1,
		};
		expect(scheduleNextReview(flat, true, start, config).intervalDays).toBe(11);
	});
});

describe("忘れていた場合", () => {
	it("間隔が延びていても 1 日に戻り、係数が下がる", () => {
		const grown = rememberOnSchedule(4);
		const reviewedAt = grown.nextReviewAt!;
		const next = scheduleNextReview(grown, false, reviewedAt);
		expect(next).toEqual({
			nextReviewAt: daysAfter(reviewedAt, 1),
			intervalDays: 1,
			easeFactor: 2.3,
		});
	});

	it("予定より早いレビューでも、忘れていたら間隔を戻す", () => {
		const grown = rememberOnSchedule(4);
		const next = scheduleNextReview(grown, false, start);
		expect(next.intervalDays).toBe(1);
		expect(next.easeFactor).toBe(2.3);
	});

	it("忘れた言葉を同じ日にまた間違えても、係数はそれ以上下げない", () => {
		const lapsed = scheduleNextReview(rememberOnSchedule(4), false, start);
		expect(lapsed.easeFactor).toBe(2.3);

		const oneHourLater = new Date(start.getTime() + 60 * 60 * 1000);
		const again = scheduleNextReview({ ...lapsed, rememberedAt: null }, false, oneHourLater);
		expect(again.easeFactor).toBe(2.3);
		// 次回出題日は、最後に間違えた時刻から数え直す
		expect(again.nextReviewAt).toEqual(daysAfter(oneHourLater, 1));
	});

	it("翌日にまた忘れていたら、係数をもう一段下げる", () => {
		const lapsed = scheduleNextReview(rememberOnSchedule(4), false, start);
		const nextDay = scheduleNextReview({ ...lapsed, rememberedAt: null }, false, lapsed.nextReviewAt!);
		expect(nextDay.easeFactor).toBe(2.1);
	});

	it("正解直後の最初の誤答では係数を下げる", () => {
		const first = rememberOnSchedule(1); // 間隔 1 日
		const oneHourLater = new Date(start.getTime() + 60 * 60 * 1000);
		expect(scheduleNextReview({ ...first, rememberedAt: start }, false, oneHourLater).easeFactor).toBe(2.3);
	});

	it("忘れ続けても係数は下限（1.3）を下回らない", () => {
		let schedule = initialReviewSchedule();
		for (let i = 0; i < 20; i++) {
			schedule = scheduleNextReview(schedule, false, daysAfter(start, i));
		}
		expect(schedule.easeFactor).toBe(1.3);
	});

	it("忘れたあとは 1 → 3 日と積み直し、その先は下がった係数で延びる", () => {
		const lapsed = scheduleNextReview(rememberOnSchedule(4), false, start);
		const first = scheduleNextReview(lapsed, true, lapsed.nextReviewAt!);
		expect(first.intervalDays).toBe(3);
		const second = scheduleNextReview(first, true, first.nextReviewAt!);
		// 3 日 × 2.3 = 6.9 → 7 日（忘れる前は 3 → 8 日だった）
		expect(second.intervalDays).toBe(7);
	});
});

describe("予定より早く覚えていた場合", () => {
	it("同じ日に解き直しても、予定を進めない", () => {
		const first = rememberOnSchedule(1);
		const oneHourLater = new Date(start.getTime() + 60 * 60 * 1000);
		expect(scheduleNextReview(first, true, oneHourLater)).toEqual(first);
	});

	it("忘れた直後に正解しても、翌日の再出題は消えない", () => {
		const lapsed = scheduleNextReview(rememberOnSchedule(3), false, start);
		const soon = new Date(start.getTime() + 5 * 60 * 1000);
		expect(scheduleNextReview(lapsed, true, soon)).toEqual(lapsed);
	});

	it("空いた日数のぶんだけ延びる（間隔 8 日を 4 日後に正解 → 10 日後）", () => {
		const third = rememberOnSchedule(3); // 間隔 8 日。予定どおりなら次は 20 日
		const lastReviewedAt = daysAfter(third.nextReviewAt!, -8);
		const reviewedAt = daysAfter(lastReviewedAt, 4);

		const next = scheduleNextReview(third, true, reviewedAt);
		// 20 日 × (4 / 8) = 10 日
		expect(next.intervalDays).toBe(10);
		expect(next.nextReviewAt).toEqual(daysAfter(reviewedAt, 10));
	});

	it("延びが今の間隔以下なら、予定を進めない（間隔 8 日を 1 日後に正解）", () => {
		const third = rememberOnSchedule(3);
		const lastReviewedAt = daysAfter(third.nextReviewAt!, -8);
		// 20 日 × (1 / 8) = 2.5 → 3 日。今の 8 日より短い
		expect(
			scheduleNextReview(third, true, daysAfter(lastReviewedAt, 1)),
		).toEqual(third);
	});

	it("予定より遅れても、予定どおりのときと同じだけ延びる", () => {
		const second = rememberOnSchedule(2);
		const late = daysAfter(second.nextReviewAt!, 30);
		expect(scheduleNextReview(second, true, late).intervalDays).toBe(8);
	});
});

describe("P4 より前に記録された状態", () => {
	// 以前の最小実装は、間隔と次回出題日を入れていなかった（行はあるが未スケジュール）。
	const legacy: ReviewSchedule = {
		nextReviewAt: null,
		intervalDays: 0,
		easeFactor: 2.5,
	};

	it("覚えていたら初回と同じ 1 日から始める", () => {
		const next = scheduleNextReview(legacy, true, start);
		expect(next.intervalDays).toBe(1);
		expect(next.nextReviewAt).toEqual(daysAfter(start, 1));
	});

	it("忘れていたら 1 日後に出題し、係数を下げる", () => {
		const next = scheduleNextReview(legacy, false, start);
		expect(next.intervalDays).toBe(1);
	});
});

describe("係数の差し替え", () => {
	it("渡した係数で間隔と難易度係数が決まる", () => {
		const config = {
			...DEFAULT_SPACED_REPETITION_CONFIG,
			firstIntervalDays: 2,
			lapseIntervalDays: 3,
			easeDeltaOnRemembered: 0.1,
			easeDeltaOnForgotten: -0.5,
		};
		const remembered = scheduleNextReview(
			initialReviewSchedule(config),
			true,
			start,
			config,
		);
		expect(remembered.intervalDays).toBe(2);
		expect(remembered.easeFactor).toBe(2.6);

		const forgotten = scheduleNextReview(
			initialReviewSchedule(config),
			false,
			start,
			config,
		);
		expect(forgotten.intervalDays).toBe(3);
		expect(forgotten.easeFactor).toBe(2);
	});
});
