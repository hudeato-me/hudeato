import { describe, expect, it } from "vitest";
import {
	CompletionStreamEventSchema,
	PLAN_LIMITS,
	PlanLimitsSchema,
	PlanSchema,
	WordListQuerySchema,
	WordMutationRequestSchema,
} from "./index";

describe("WordMutationRequestSchema", () => {
	const meaning = { meaning: "短命な", slot: 1 };

	it("autoComplete=true なら意味が空でも通る", () => {
		expect(
			WordMutationRequestSchema.safeParse({
				text: "ephemeral",
				meanings: [],
				autoComplete: true,
			}).success,
		).toBe(true);
	});

	it("autoComplete しないときは意味が必須", () => {
		for (const meanings of [[], [{ meaning: " ", slot: 1 }]]) {
			expect(
				WordMutationRequestSchema.safeParse({ text: "a", meanings }).success,
			).toBe(false);
		}
	});

	it("同じ slot や id の意味は受け付けない", () => {
		for (const meanings of [
			[meaning, meaning],
			[
				{ ...meaning, id: "same" },
				{ ...meaning, id: "same", slot: 2 },
			],
		]) {
			expect(
				WordMutationRequestSchema.safeParse({ text: "a", meanings }).success,
			).toBe(false);
		}
	});
});

describe("WordListQuerySchema", () => {
	it("省略時の既定値を埋め、limit は上限を超えられない", () => {
		expect(WordListQuerySchema.parse({})).toEqual({
			limit: 50,
			filter: "all",
		});
		expect(WordListQuerySchema.parse({ limit: "100" }).limit).toBe(100);
		expect(WordListQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
	});
});

describe("CompletionStreamEventSchema", () => {
	it("生成途中の意味は、欠けた項目や null を受け付ける", () => {
		const event = {
			type: "partial",
			meanings: [{}, { meaning: null }, { meaning: "短", example: null }],
		};
		expect(CompletionStreamEventSchema.parse(event)).toEqual(event);
	});

	it("知らない type は受け付けない", () => {
		expect(
			CompletionStreamEventSchema.safeParse({ type: "unknown" }).success,
		).toBe(false);
	});
});

describe("PLAN_LIMITS", () => {
	it("すべてのプランに上限の定義がある", () => {
		for (const plan of PlanSchema.options) {
			expect(PlanLimitsSchema.safeParse(PLAN_LIMITS[plan]).success).toBe(true);
		}
	});
});
