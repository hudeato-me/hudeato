import { z } from "zod";

// review_log.previous_state の形。スワイプで変わる前の学習状態（日時はミリ秒）。
export const SwipePreviousStateSchema = z.object({
	// 1回のスワイプで残した記録（意味ごとに1件）に共通の値
	swipeId: z.string(),
	isRemembered: z.boolean(),
	// null はまだ一度もレビューしていなかった
	reviewState: z
		.object({
			nextReviewAt: z.number().nullable(),
			intervalDays: z.number(),
			easeFactor: z.number(),
			rememberedAt: z.number().nullable(),
		})
		.nullable(),
	word: z.object({
		isMastered: z.boolean(),
		lastReviewedAt: z.number().nullable(),
	}),
});
export type SwipePreviousState = z.infer<typeof SwipePreviousStateSchema>;
