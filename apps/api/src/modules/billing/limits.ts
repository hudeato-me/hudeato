import {
	PLAN_LIMITS,
	type LimitExceededError,
	type LimitKind,
	type Plan,
	type PlanLimits,
} from "@hudeato/schema";
import { HTTPException } from "hono/http-exception";
import { logError } from "../../lib/log";
import type { AiQuota } from "../ai/completion";
import { getBillingConfig, type BillingContext } from "./config";
import { effectivePlan, loadSubscriptionState, redisFor } from "./entitlement";
import {
	countUserSets,
	countUserWords,
	decrementAiUsage,
	findAiUsageCount,
	incrementAiUsage,
} from "./repository";

// ===========================================================================
// プランの上限判定。超えていたら PlanLimitError を投げる。
// 課金が未設定なら、どの関数も何も確かめず何も数えない。
// ===========================================================================

// そのまま投げれば 402 の応答になる。SSE などで本文が要るときは body を使う。
export class PlanLimitError extends HTTPException {
	constructor(readonly body: LimitExceededError) {
		super(402, {
			message: "limit_exceeded",
			res: Response.json(body, { status: 402 }),
		});
	}
}

// 適用する上限。課金が未設定なら null。
const findEnforcedLimits = async (
	billing: BillingContext,
	userId: string,
): Promise<{ plan: Plan; limits: Readonly<PlanLimits> } | null> => {
	if (!getBillingConfig(billing.env)) return null;
	const plan = effectivePlan(await loadSubscriptionState(billing, userId));
	return { plan, limits: PLAN_LIMITS[plan] };
};

// 作成が終わった（または失敗した）ら必ず呼ぶ
export type ReleaseSlot = () => Promise<void>;

const noop: ReleaseSlot = async () => {};

// 作成中の件数が残り続けないための期限。作成1件にかかる時間より十分長くする
const PENDING_TTL_SECONDS = 30;

// 件数の上限がある作成の枠を1つ確保する。
// 件数を数えてから作るまでの間に別の作成が割り込んでも超えないように、
// 作成中の件数を Redis に先に積み、保存済みの件数と合わせて判定する。
const reserveSlot = async (
	billing: BillingContext,
	userId: string,
	kind: Extract<LimitKind, "sets" | "words">,
	countSaved: () => Promise<number>,
): Promise<ReleaseSlot> => {
	const enforced = await findEnforcedLimits(billing, userId);
	if (!enforced) return noop;
	const max = enforced.limits[kind];
	if (max === null) return noop;

	const redis = redisFor(billing.env);
	const key = `billing:pending:${kind}:${userId}`;
	let pending = 1;
	let release = noop;
	try {
		const [next] = await redis
			.pipeline()
			.incr(key)
			.expire(key, PENDING_TTL_SECONDS)
			.exec<[number, number]>();
		pending = Math.max(next, 1);
		release = async () => {
			try {
				await redis.decr(key);
			} catch (error) {
				logError("redis.creation_slot.release_failed", error);
			}
		};
	} catch (error) {
		// Redis が使えないときは、保存済みの件数だけで判定する
		logError("redis.creation_slot.reserve_failed", error);
	}

	try {
		if ((await countSaved()) + pending > max) {
			throw new PlanLimitError({
				error: "limit_exceeded",
				limit: kind,
				plan: enforced.plan,
				max,
			});
		}
	} catch (error) {
		await release();
		throw error;
	}
	return release;
};

export const assertCanCreateSet = (
	billing: BillingContext,
	userId: string,
): Promise<ReleaseSlot> =>
	reserveSlot(billing, userId, "sets", () => countUserSets(billing.db, userId));

export const assertCanCreateWord = (
	billing: BillingContext,
	userId: string,
): Promise<ReleaseSlot> =>
	reserveSlot(billing, userId, "words", () => countUserWords(billing.db, userId));

// AI の利用回数を数える月（UTC の暦月 'YYYY-MM'）
export const usageMonth = (now: Date = new Date()) => now.toISOString().slice(0, 7);

// 数えた分を返すための控え（キューのメッセージに載せられる形）。数えていなければ null
export type AiReservation = { userId: string; month: string } | null;

// AI を呼ぶ直前に1回分を確保する（キャッシュで足りるときは呼ばない）。
export const reserveAiCompletion = async (
	billing: BillingContext,
	userId: string,
	now: Date = new Date(),
): Promise<AiReservation> => {
	const enforced = await findEnforcedLimits(billing, userId);
	if (!enforced) return null;
	const max = enforced.limits.aiCompletionsPerMonth;
	if (max === null) return null;

	const month = usageMonth(now);
	if (max === 0 || !(await incrementAiUsage(billing.db, userId, month, max))) {
		throw aiLimitExceeded(enforced.plan, max);
	}
	return { userId, month };
};

const aiLimitExceeded = (plan: Plan, max: number) =>
	new PlanLimitError({
		error: "limit_exceeded",
		limit: "aiCompletions",
		plan,
		max,
	});

// これから AI を呼ぶ余地があるかを、数えずに確かめる。
// 補完を裏で走らせる前に、上限に達していることを応答で知らせるために使う。
export const assertAiCompletionAvailable = async (
	billing: BillingContext,
	userId: string,
	now: Date = new Date(),
): Promise<void> => {
	const enforced = await findEnforcedLimits(billing, userId);
	if (!enforced) return;
	const max = enforced.limits.aiCompletionsPerMonth;
	if (max === null) return;

	if ((await findAiUsageCount(billing.db, userId, usageMonth(now))) >= max) {
		throw aiLimitExceeded(enforced.plan, max);
	}
};

// AI の呼び出しが失敗したときに1回分を返す。
// 失敗の後始末の途中で呼ぶため、ここで起きたエラーは投げない。
export const releaseAiCompletion = async (
	billing: BillingContext,
	reservation: AiReservation,
) => {
	if (!reservation) return;
	try {
		await decrementAiUsage(billing.db, reservation.userId, reservation.month);
	} catch (error) {
		logError("billing.ai_usage.release_failed", error);
	}
};

// 補完の処理に渡す、AI の利用回数の枠
export const createAiQuota = (billing: BillingContext): AiQuota => ({
	reserve: async (userId) => {
		const reservation = await reserveAiCompletion(billing, userId);
		return () => releaseAiCompletion(billing, reservation);
	},
});
