import type { Plan } from "@hudeato/schema";
import { logError } from "../../lib/log";
import { getRedis } from "../../lib/redis/redis";
import type { Bindings } from "../../types";
import type { BillingContext } from "./config";
import { findSubscription, type SubscriptionRow } from "./repository";

// Webhook が届いたら消すので、消し損ねたときに古い状態が残る時間でもある
const CACHE_TTL_SECONDS = 60;

export type SubscriptionState = Pick<
	SubscriptionRow,
	"plan" | "status" | "currentPeriodEnd" | "cancelAtPeriodEnd"
>;

// いま実際に使えるプラン。
// row.plan は通知を受けた時点の判定なので、期間の終わりが決まっている契約
// （解約済み・期間末で解約予定）は、時刻が過ぎたら通知を待たずに free にする。
// past_due の猶予は Polar に任せる（打ち切るときは Polar が状態を変えて通知する）。
export const effectivePlan = (
	state: SubscriptionState | null | undefined,
	now: Date = new Date(),
): Plan => {
	if (state?.plan !== "pro") return "free";

	const endsAtPeriodEnd = state.status === "canceled" || state.cancelAtPeriodEnd;
	if (!endsAtPeriodEnd) return "pro";

	return state.currentPeriodEnd && state.currentPeriodEnd > now ? "pro" : "free";
};

// Redis には日時をミリ秒で持つ
type CachedState = {
	state:
		| (Omit<SubscriptionState, "currentPeriodEnd"> & {
				currentPeriodEnd: number | null;
		  })
		| null;
};

const cacheKey = (userId: string) => `billing:subscription:${userId}`;

export const redisFor = (env: Bindings) =>
	getRedis({
		upstashRedisRestUrl: env.UPSTASH_REDIS_REST_URL,
		upstashRedisRestToken: env.UPSTASH_REDIS_REST_TOKEN,
	});

// 契約状態を読む（無ければ null）。Redis が使えなくても DB から読んで続ける。
export const loadSubscriptionState = async (
	{ env, db }: BillingContext,
	userId: string,
): Promise<SubscriptionState | null> => {
	const redis = redisFor(env);
	try {
		const cached = await redis.get<CachedState>(cacheKey(userId));
		if (cached) {
			const { state } = cached;
			return state && {
				...state,
				currentPeriodEnd:
					state.currentPeriodEnd === null ? null : new Date(state.currentPeriodEnd),
			};
		}
	} catch (error) {
		logError("redis.subscription_cache.read_failed", error);
	}

	const row = await findSubscription(db, userId);
	const state: SubscriptionState | null = row
		? {
				plan: row.plan,
				status: row.status,
				currentPeriodEnd: row.currentPeriodEnd,
				cancelAtPeriodEnd: row.cancelAtPeriodEnd,
			}
		: null;

	try {
		const value: CachedState = {
			state: state && {
				...state,
				currentPeriodEnd: state.currentPeriodEnd?.getTime() ?? null,
			},
		};
		await redis.set(cacheKey(userId), value, { ex: CACHE_TTL_SECONDS });
	} catch (error) {
		logError("redis.subscription_cache.write_failed", error);
	}

	return state;
};

export const clearSubscriptionCache = async (env: Bindings, userId: string) => {
	try {
		await redisFor(env).del(cacheKey(userId));
	} catch (error) {
		logError("redis.subscription_cache.clear_failed", error);
	}
};
