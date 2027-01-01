import { z } from "zod";

// ---------------------------------------------------------------------------
// プランと課金の共有スキーマ
// ---------------------------------------------------------------------------

export const PlanSchema = z.enum(["free", "pro"]);
export type Plan = z.infer<typeof PlanSchema>;

// プランごとの上限。null は無制限。
export const PlanLimitsSchema = z.object({
	sets: z.number().int().nonnegative().nullable(),
	words: z.number().int().nonnegative().nullable(),
	aiCompletionsPerMonth: z.number().int().nonnegative().nullable(),
});
export type PlanLimits = z.infer<typeof PlanLimitsSchema>;

export const PLAN_LIMITS: Readonly<Record<Plan, Readonly<PlanLimits>>> = {
	free: { sets: 3, words: 500, aiCompletionsPerMonth: 100 },
	pro: { sets: null, words: null, aiCompletionsPerMonth: 2000 },
};

export const LimitKindSchema = z.enum(["sets", "words", "aiCompletions"]);
export type LimitKind = z.infer<typeof LimitKindSchema>;

// 上限超過(HTTP 402)の本文
export const LimitExceededErrorSchema = z.object({
	error: z.literal("limit_exceeded"),
	limit: LimitKindSchema,
	plan: PlanSchema,
	max: z.number().int().nonnegative(),
});
export type LimitExceededError = z.infer<typeof LimitExceededErrorSchema>;

// GET /billing/me のレスポンス
export const BillingMeSchema = z.object({
	// false なら課金が未設定で、上限は適用されない
	billingEnabled: z.boolean(),
	plan: PlanSchema,
	// 決済サービスのサブスク状態（active / canceled / past_due など）。未契約は null
	status: z.string().nullable(),
	// ISO 8601
	currentPeriodEnd: z.string().nullable(),
	cancelAtPeriodEnd: z.boolean(),
	limits: PlanLimitsSchema,
	usage: z.object({
		sets: z.number().int().nonnegative(),
		words: z.number().int().nonnegative(),
		// UTC の暦月で数える
		aiCompletionsThisMonth: z.number().int().nonnegative(),
	}),
});
export type BillingMe = z.infer<typeof BillingMeSchema>;

// GET /billing/plans のレスポンス。商品が取得できなければ pro は null
export const BillingPlansSchema = z.object({
	pro: z
		.object({
			// 通貨の最小単位（USD ならセント、JPY なら円）
			priceAmount: z.number().int().nonnegative(),
			// ISO 4217（小文字）
			priceCurrency: z.string(),
			recurringInterval: z.enum(["day", "week", "month", "year"]),
		})
		.nullable(),
});
export type BillingPlans = z.infer<typeof BillingPlansSchema>;

// POST /billing/checkout と /billing/portal のレスポンス（遷移先）
export const BillingRedirectResponseSchema = z.object({
	url: z.string().url(),
});
export type BillingRedirectResponse = z.infer<
	typeof BillingRedirectResponseSchema
>;
