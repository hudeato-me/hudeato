import { Hono } from "hono";
import {
	type BillingMe,
	type BillingPlans,
	type BillingRedirectResponse,
} from "@hudeato/schema";
import {
	createCheckout,
	createPortal,
	getBillingMe,
	getBillingPlans,
	type RedirectResult,
} from "../modules/billing/service";
import type { Bindings, WordsRouteVariables } from "../types";

// 決済・契約の遷移先を作れなかった理由ごとの状態コード
const REDIRECT_ERROR_STATUS = {
	billing_disabled: 503,
	already_subscribed: 409,
	no_subscription: 404,
	provider_error: 502,
} as const;

const toRedirect = (result: RedirectResult) =>
	"url" in result
		? ({ body: result satisfies BillingRedirectResponse, status: 200 } as const)
		: ({ body: result, status: REDIRECT_ERROR_STATUS[result.error] } as const);

// 課金API。マウント: /api/v1/billing
const billing = new Hono<{ Bindings: Bindings; Variables: WordsRouteVariables }>()
	// 現在のプラン・上限・使用量
	.get("/me", async (c) => {
		const result = await getBillingMe(
			{ env: c.env, db: c.get("db") },
			c.get("userId"),
		);
		return c.json(result satisfies BillingMe);
	})
	// 有料プランの価格
	.get("/plans", async (c) => {
		const result = await getBillingPlans(c.env);
		return c.json(result satisfies BillingPlans);
	})
	// 決済画面の URL
	.post("/checkout", async (c) => {
		const { body, status } = toRedirect(
			await createCheckout({ env: c.env, db: c.get("db") }, c.get("userId")),
		);
		return c.json(body, status);
	})
	// 契約の管理画面（解約・支払い方法の変更）の URL
	.post("/portal", async (c) => {
		const { body, status } = toRedirect(
			await createPortal({ env: c.env, db: c.get("db") }, c.get("userId")),
		);
		return c.json(body, status);
	});

export default billing;
