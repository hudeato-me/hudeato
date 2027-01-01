import { SDKValidationError } from "@polar-sh/sdk/models/errors/sdkvalidationerror";
import {
	validateEvent,
	WebhookVerificationError,
} from "@polar-sh/sdk/webhooks";
import type { Context } from "hono";
import { createDb } from "./db";
import { logError, logWarn } from "./lib/log";
import { getBillingConfig } from "./modules/billing/config";
import { clearSubscriptionCache } from "./modules/billing/entitlement";
import { applySubscription } from "./modules/billing/sync";
import type { Bindings } from "./types";

// Polar の Webhook。本文には顧客の情報が含まれるため、ログには種類だけを出す。

const SUBSCRIPTION_EVENTS = [
	"subscription.created",
	"subscription.active",
	"subscription.updated",
	"subscription.canceled",
	"subscription.uncanceled",
	"subscription.revoked",
] as const;

type PolarEvent = ReturnType<typeof validateEvent>;
type SubscriptionEvent = Extract<
	PolarEvent,
	{ type: (typeof SUBSCRIPTION_EVENTS)[number] }
>;

const isSubscriptionEventType = (type: unknown): boolean =>
	(SUBSCRIPTION_EVENTS as readonly unknown[]).includes(type);

const isSubscriptionEvent = (event: PolarEvent): event is SubscriptionEvent =>
	isSubscriptionEventType(event.type);

export const handlePolarWebhook = async (
	c: Context<{ Bindings: Bindings }>,
) => {
	const config = getBillingConfig(c.env);
	// 設定が揃うまでは失敗を返し、Polar の再送に任せる
	if (!config) return c.json({ error: "billing_disabled" }, 503);

	const body = await c.req.text();
	let event: PolarEvent;
	try {
		event = validateEvent(body, c.req.header(), config.webhookSecret);
	} catch (error) {
		if (error instanceof WebhookVerificationError) {
			// 署名の鍵が食い違うと契約が反映されないので、気づけるようにする
			logWarn("billing.webhook_rejected");
			return c.json({ error: "invalid_signature" }, 403);
		}
		if (error instanceof SDKValidationError) {
			// ここに来るのは署名が正しい通知だけ。SDK が知らない種類は受け取って終わる
			const { type } = JSON.parse(body) as { type?: unknown };
			if (!isSubscriptionEventType(type)) {
				return c.json({ received: true }, 202);
			}
			// 反映すべき通知を読めないのは異常なので、失敗を返して再送させる
			logError("billing.webhook_unreadable", error, { type: String(type) });
			return c.json({ error: "unreadable_event" }, 500);
		}
		throw error;
	}

	if (!isSubscriptionEvent(event)) return c.json({ received: true }, 202);

	const db = createDb(c.env.TURSO_DATABASE_URL, c.env.TURSO_AUTH_TOKEN);
	const userId = await applySubscription(db, event.data, {
		proProductId: config.proProductId,
		revoked: event.type === "subscription.revoked",
	});
	if (userId) await clearSubscriptionCache(c.env, userId);

	return c.json({ received: true }, 202);
};
