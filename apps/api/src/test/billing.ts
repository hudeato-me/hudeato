import { createHmac, randomUUID } from "node:crypto";
import { createMemoryKv } from "../dev/fake-kv";
import { startFakeRedisServer } from "../dev/fake-redis";
import type { Bindings } from "../types";
import type { TestContext } from "./setup";

// 課金を有効にした Bindings と、本物と同じ署名を付けた Polar の通知を作る。

export const PRO_PRODUCT_ID = "prod-pro";
export const WEBHOOK_SECRET = "test-webhook-secret";

export const createBillingEnv = async (
	ctx: TestContext,
	overrides: Partial<Bindings> = {},
) => {
	const redis = await startFakeRedisServer();
	const env = {
		TURSO_DATABASE_URL: `file:${ctx.dbPath}`,
		TURSO_AUTH_TOKEN: "",
		BETTER_AUTH_BASE_URL: "http://localhost",
		BETTER_AUTH_SECRET: "test-secret-key-for-integration-tests",
		UPSTASH_REDIS_REST_URL: redis.url,
		UPSTASH_REDIS_REST_TOKEN: redis.token,
		POLAR_ACCESS_TOKEN: "polar-test-token",
		POLAR_WEBHOOK_SECRET: WEBHOOK_SECRET,
		POLAR_PRO_PRODUCT_ID: PRO_PRODUCT_ID,
		POLAR_SERVER: "sandbox",
		WEB_ORIGIN: "https://web.example.com",
		MEANING_CACHE: createMemoryKv(),
		...overrides,
	} as Bindings;
	return { env, closeRedis: redis.close };
};

export type SubscriptionFixture = {
	id?: string;
	userId: string | null;
	status?: string;
	productId?: string;
	modifiedAt?: Date;
	currentPeriodEnd?: Date;
	cancelAtPeriodEnd?: boolean;
	endedAt?: Date | null;
};

const CREATED_AT = "2026-01-01T00:00:00Z";

// Polar が送る subscription.* の本文（SDK の検証を通る形）
export const subscriptionEvent = (
	type: string,
	{
		id = "sub-1",
		userId,
		status = "active",
		productId = PRO_PRODUCT_ID,
		modifiedAt = new Date("2026-02-01T00:00:00Z"),
		currentPeriodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
		cancelAtPeriodEnd = false,
		endedAt = null,
	}: SubscriptionFixture,
) => ({
	type,
	timestamp: modifiedAt.toISOString(),
	data: {
		id,
		created_at: CREATED_AT,
		modified_at: modifiedAt.toISOString(),
		amount: 500,
		currency: "jpy",
		recurring_interval: "month",
		recurring_interval_count: 1,
		status,
		current_period_start: CREATED_AT,
		current_period_end: currentPeriodEnd.toISOString(),
		trial_start: null,
		trial_end: null,
		cancel_at_period_end: cancelAtPeriodEnd,
		canceled_at: null,
		started_at: CREATED_AT,
		ends_at: null,
		ended_at: endedAt?.toISOString() ?? null,
		customer_id: "cus-1",
		product_id: productId,
		discount_id: null,
		checkout_id: null,
		customer_cancellation_reason: null,
		customer_cancellation_comment: null,
		metadata: {},
		customer: {
			id: "cus-1",
			created_at: CREATED_AT,
			modified_at: null,
			metadata: {},
			external_id: userId,
			email: "customer@example.com",
			email_verified: true,
			name: null,
			billing_address: null,
			tax_id: null,
			organization_id: "org-1",
			deleted_at: null,
			avatar_url: "https://example.com/avatar.png",
		},
		product: {
			id: productId,
			created_at: CREATED_AT,
			modified_at: null,
			trial_interval: null,
			trial_interval_count: null,
			name: "Pro",
			description: null,
			visibility: "public",
			recurring_interval: "month",
			recurring_interval_count: 1,
			is_recurring: true,
			is_archived: false,
			organization_id: "org-1",
			metadata: {},
			prices: [],
			benefits: [],
			medias: [],
			attached_custom_fields: [],
		},
		discount: null,
		prices: [],
		meters: [],
	},
});

// Standard Webhooks の署名を付けたヘッダ
export const signedHeaders = (body: string, secret = WEBHOOK_SECRET) => {
	const id = `msg_${randomUUID()}`;
	const timestamp = String(Math.floor(Date.now() / 1000));
	const signature = createHmac("sha256", Buffer.from(secret, "utf-8"))
		.update(`${id}.${timestamp}.${body}`)
		.digest("base64");
	return {
		"content-type": "application/json",
		"webhook-id": id,
		"webhook-timestamp": timestamp,
		"webhook-signature": `v1,${signature}`,
	};
};
