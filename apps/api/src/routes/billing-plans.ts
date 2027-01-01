import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import type { BillingPlans } from "@hudeato/schema";
import { logError } from "../lib/log";
import { getBillingConfig } from "../modules/billing/config";
import { getBillingPlans } from "../modules/billing/service";
import type { Bindings } from "../types";
import {
	consumeRateLimit,
	PUBLIC_PLANS_BUCKET,
	retryAfterSeconds,
} from "../utils/rate-limiter";

// 有料プランの価格。ログインする前の紹介ページにも載せるので、認証を通さない。
// 返すのは公開している価格だけで、利用者の情報は含まない。マウント: /api/v1/billing/plans
// 誰でも呼べるので、IP ごとに回数を抑える。
const publicPlansLimit = createMiddleware<{ Bindings: Bindings }>(async (c, next) => {
	const ip = c.req.header("cf-connecting-ip");
	if (!ip || !getBillingConfig(c.env)) return next();
	try {
		const { success, reset } = await consumeRateLimit(
			{
				upstashRedisRestUrl: c.env.UPSTASH_REDIS_REST_URL,
				upstashRedisRestToken: c.env.UPSTASH_REDIS_REST_TOKEN,
			},
			PUBLIC_PLANS_BUCKET,
			ip,
		);
		if (!success) {
			c.header("Retry-After", retryAfterSeconds(reset));
			return c.json({ error: "Too Many Requests" }, 429);
		}
	} catch (error) {
		// 公開している価格なので、数えられないときは通す（Polar へはキャッシュが守る）
		logError("redis.rate_limit_failed", error);
	}
	return next();
});

const billingPlans = new Hono<{ Bindings: Bindings }>().get("/", publicPlansLimit, async (c) => {
	const result = await getBillingPlans(c.env);
	return c.json(result satisfies BillingPlans);
});

export default billingPlans;
