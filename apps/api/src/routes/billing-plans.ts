import { Hono } from "hono";
import type { BillingPlans } from "@hudeato/schema";
import { getBillingPlans } from "../modules/billing/service";
import type { Bindings } from "../types";

// 有料プランの価格。ログインする前の紹介ページにも載せるので、認証を通さない。
// 返すのは公開している価格だけで、利用者の情報は含まない。マウント: /api/v1/billing/plans
const billingPlans = new Hono<{ Bindings: Bindings }>().get("/", async (c) => {
	const result = await getBillingPlans(c.env);
	return c.json(result satisfies BillingPlans);
});

export default billingPlans;
