import type { Subscription } from "@polar-sh/sdk/models/components/subscription";
import { eq } from "drizzle-orm";
import { subscription, user } from "../../db";
import type { Db } from "../../types/words-route-type";
import { effectivePlan } from "./entitlement";
import type { SubscriptionRow } from "./repository";

// Polar から届いたサブスクの状態を subscription テーブルに反映する。
// 通知は順番どおりに届くとは限らず、同じものが何度も届く。

type SubscriptionRecord = Pick<
	SubscriptionRow,
	| "userId"
	| "polarCustomerId"
	| "polarSubscriptionId"
	| "plan"
	| "status"
	| "currentPeriodEnd"
	| "cancelAtPeriodEnd"
	| "updatedAt"
>;

const ACCESS_STATUSES: ReadonlySet<Subscription["status"]> = new Set([
	"active",
	"trialing",
	"past_due",
	// 終了済み。利用できる期限（currentPeriodEnd に入れる終了時刻）までは使える
	"canceled",
]);

const toRecord = (
	userId: string,
	data: Subscription,
	options: { proProductId: string; revoked: boolean },
): SubscriptionRecord => ({
	userId,
	polarCustomerId: data.customerId,
	polarSubscriptionId: data.id,
	plan:
		!options.revoked &&
		data.productId === options.proProductId &&
		ACCESS_STATUSES.has(data.status)
			? "pro"
			: "free",
	status: data.status,
	// 返金などで即時に終了したサブスクは、請求期間が残っていても endedAt で打ち切る
	currentPeriodEnd:
		data.status === "canceled"
			? (data.endedAt ?? data.endsAt ?? data.currentPeriodEnd)
			: data.currentPeriodEnd,
	cancelAtPeriodEnd: data.cancelAtPeriodEnd,
	// この行の updatedAt は、反映した Polar 側の状態の時刻（古い通知を見分ける）
	updatedAt: data.modifiedAt ?? data.createdAt,
});

// 届いた状態で今の行を置き換えてよいか。
const supersedes = (
	current: SubscriptionRow,
	incoming: SubscriptionRecord,
	now: Date,
): boolean => {
	const isNewer = incoming.updatedAt >= current.updatedAt;
	if (incoming.polarSubscriptionId === current.polarSubscriptionId) return isNewer;

	// 別のサブスク（解約して契約し直した場合など）。
	// 使える契約を、終わった契約の通知で上書きしない。
	const currentGrants = effectivePlan(current, now) === "pro";
	const incomingGrants =
		effectivePlan(incoming, now) === "pro" &&
		(!incoming.currentPeriodEnd || incoming.currentPeriodEnd > now);
	if (incomingGrants) return !currentGrants || isNewer;
	return !currentGrants && isNewer;
};

// 反映したユーザーの ID を返す。対応するユーザーがいなければ null。
export const applySubscription = async (
	db: Db,
	data: Subscription,
	options: { proProductId: string; revoked: boolean },
): Promise<string | null> => {
	const userId = data.customer.externalId;
	if (!userId) return null;

	return db.transaction(async (tx) => {
		// 削除済みのアカウントへの通知は捨てる
		const [owner] = await tx
			.select({ id: user.id })
			.from(user)
			.where(eq(user.id, userId));
		if (!owner) return null;

		const [current] = await tx
			.select()
			.from(subscription)
			.where(eq(subscription.userId, userId));
		const incoming = toRecord(userId, data, options);
		if (current && !supersedes(current, incoming, new Date())) return userId;

		await tx
			.insert(subscription)
			.values(incoming)
			.onConflictDoUpdate({ target: subscription.userId, set: incoming });
		return userId;
	});
};
