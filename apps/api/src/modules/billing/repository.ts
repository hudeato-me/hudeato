import { and, count, eq, gt, lt, sql } from "drizzle-orm";
import { aiUsage, subscription, user, word, wordSet } from "../../db";
import type { Db } from "../../types/words-route-type";

export type SubscriptionRow = typeof subscription.$inferSelect;

export const findSubscription = async (db: Db, userId: string) =>
	db.query.subscription.findFirst({
		where: eq(subscription.userId, userId),
	});

export const deleteSubscription = async (db: Db, userId: string) => {
	await db.delete(subscription).where(eq(subscription.userId, userId));
};

export const findUserContact = async (db: Db, userId: string) =>
	db.query.user.findFirst({
		where: eq(user.id, userId),
		columns: { email: true, name: true },
	});

export const countUserSets = async (db: Db, userId: string): Promise<number> => {
	const [{ total }] = await db
		.select({ total: count() })
		.from(wordSet)
		.where(eq(wordSet.userId, userId));
	return total;
};

export const countUserWords = async (db: Db, userId: string): Promise<number> => {
	const [{ total }] = await db
		.select({ total: count() })
		.from(word)
		.where(eq(word.userId, userId));
	return total;
};

export const findAiUsageCount = async (
	db: Db,
	userId: string,
	month: string,
): Promise<number> => {
	const row = await db.query.aiUsage.findFirst({
		where: and(eq(aiUsage.userId, userId), eq(aiUsage.month, month)),
		columns: { count: true },
	});
	return row?.count ?? 0;
};

// 上限未満のときだけ1増やし、増やせたかを返す。
// 判定と加算を1文で行うため、同時に呼ばれても上限を超えない。max は1以上。
export const incrementAiUsage = async (
	db: Db,
	userId: string,
	month: string,
	max: number,
): Promise<boolean> => {
	const rows = await db
		.insert(aiUsage)
		.values({ userId, month, count: 1 })
		.onConflictDoUpdate({
			target: [aiUsage.userId, aiUsage.month],
			set: { count: sql`${aiUsage.count} + 1` },
			setWhere: lt(aiUsage.count, max),
		})
		.returning({ count: aiUsage.count });
	return rows.length > 0;
};

export const decrementAiUsage = async (db: Db, userId: string, month: string) => {
	await db
		.update(aiUsage)
		.set({ count: sql`${aiUsage.count} - 1` })
		.where(
			and(
				eq(aiUsage.userId, userId),
				eq(aiUsage.month, month),
				gt(aiUsage.count, 0),
			),
		);
};
