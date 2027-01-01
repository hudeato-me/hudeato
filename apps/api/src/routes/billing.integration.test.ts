import { HTTPValidationError } from "@polar-sh/sdk/models/errors/httpvalidationerror";
import { ResourceNotFound } from "@polar-sh/sdk/models/errors/resourcenotfound";
import { eq } from "drizzle-orm";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { aiUsage, subscription, user, word, wordSet } from "../db";
import worker from "../index";
import { cancelSubscriptionForUser } from "../modules/billing/service";
import { usageMonth } from "../modules/billing/limits";
import {
	createBillingEnv,
	PRO_PRODUCT_ID,
	signedHeaders,
	subscriptionEvent,
	type SubscriptionFixture,
} from "../test/billing";
import { createTestDb, extractCookies } from "../test/helpers";
import { createTestContext, type TestContext } from "../test/setup";
import type { Bindings } from "../types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

// ===========================================================================
// 課金API 結合テスト（本番の Worker をそのまま使い、Polar への通信だけを差し替える）
// ===========================================================================

const polar = vi.hoisted(() => ({
	products: { get: vi.fn() },
	checkouts: { create: vi.fn() },
	customerSessions: { create: vi.fn() },
	customers: { deleteExternal: vi.fn() },
}));

vi.mock("../modules/billing/polar-client", () => ({
	createPolarClient: () => polar,
}));

let ctx: TestContext & { _applyMigrations: () => Promise<void> };
let db: ReturnType<typeof createTestDb>;
let env: Bindings;
let closeRedis: () => Promise<void>;
let cookie: string;
let userId: string;

const executionContext = {
	waitUntil: () => {},
	passThroughOnException: () => {},
	props: {},
};

const request = (path: string, init: RequestInit = {}, bindings = env) =>
	worker.fetch(
		new Request(`http://localhost${path}`, init),
		bindings,
		executionContext,
	);

const call = (method: string, path: string, body?: unknown, bindings = env) =>
	request(
		path,
		{
			method,
			headers: {
				Cookie: cookie,
				...(body === undefined ? {} : { "Content-Type": "application/json" }),
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		},
		bindings,
	);

const sendWebhook = (payload: unknown, secret?: string) => {
	const body = JSON.stringify(payload);
	return request("/api/webhooks/polar", {
		method: "POST",
		headers: signedHeaders(body, secret),
		body,
	});
};

const notify = (
	type: string,
	fixture: Partial<SubscriptionFixture> = {},
) => sendWebhook(subscriptionEvent(type, { userId, ...fixture }));

const me = async (): Promise<Json> =>
	(await call("GET", "/api/v1/billing/me")).json();

const storedSubscription = () =>
	db.query.subscription.findFirst({ where: eq(subscription.userId, userId) });

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000);
const at = (isoDate: string) => new Date(`${isoDate}T00:00:00Z`);

beforeAll(async () => {
	ctx = createTestContext() as TestContext & {
		_applyMigrations: () => Promise<void>;
	};
	await ctx._applyMigrations();
	db = createTestDb(ctx);
	({ env, closeRedis } = await createBillingEnv(ctx));

	const res = await request("/api/auth/sign-up/email", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			email: "billing@example.com",
			password: "password123456",
			name: "Billing User",
		}),
	});
	cookie = extractCookies(res);
	const created = await db.query.user.findFirst({
		where: eq(user.email, "billing@example.com"),
	});
	userId = created!.id;
});

afterAll(async () => {
	await closeRedis();
	ctx.cleanup();
});

beforeEach(() => {
	vi.resetAllMocks();
});

// テストごとに未契約・セットなしの状態に戻す（Redis の契約キャッシュも作り直す）
afterEach(async () => {
	await db.delete(subscription);
	await db.delete(aiUsage);
	await db.delete(wordSet);
	await closeRedis();
	const next = await createBillingEnv(ctx);
	env = next.env;
	closeRedis = next.closeRedis;
	// Redis を作り直すとログインも消えるため、取り直す
	const res = await request("/api/auth/sign-in/email", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			email: "billing@example.com",
			password: "password123456",
		}),
	});
	cookie = extractCookies(res);
});

describe("POST /api/webhooks/polar", () => {
	it("署名が正しい通知でプランが pro になり、キャッシュも更新される", async () => {
		// 反映前の状態を読ませてキャッシュに載せる
		expect((await me()).plan).toBe("free");

		const res = await notify("subscription.active");

		expect(res.status).toBe(202);
		const body = await me();
		expect(body).toMatchObject({
			billingEnabled: true,
			plan: "pro",
			status: "active",
			cancelAtPeriodEnd: false,
			limits: { sets: null, words: null, aiCompletionsPerMonth: 2000 },
		});
		expect(new Date(body.currentPeriodEnd).getTime()).toBeGreaterThan(Date.now());
		expect(await storedSubscription()).toMatchObject({
			polarCustomerId: "cus-1",
			polarSubscriptionId: "sub-1",
		});
	});

	it("署名が違う・本文が改ざんされた・署名が無い通知は403で何も保存しない", async () => {
		const wrongSecret = await sendWebhook(
			subscriptionEvent("subscription.active", { userId }),
			"another-secret",
		);
		expect(wrongSecret.status).toBe(403);

		const body = JSON.stringify(subscriptionEvent("subscription.active", { userId }));
		const tampered = await request("/api/webhooks/polar", {
			method: "POST",
			headers: signedHeaders(body),
			body: body.replace('"active"', '"trialing"'),
		});
		expect(tampered.status).toBe(403);

		const unsigned = await request("/api/webhooks/polar", { method: "POST", body });
		expect(unsigned.status).toBe(403);

		expect(await storedSubscription()).toBeUndefined();
	});

	it("通知の本文をログに出さない", async () => {
		const spies = (["log", "info", "warn", "error", "debug"] as const).map((name) =>
			vi.spyOn(console, name).mockImplementation(() => {}),
		);

		await notify("subscription.active");
		// 読めない形の通知（署名は正しい）
		const broken = await sendWebhook({
			type: "subscription.updated",
			data: { customer: { email: "customer@example.com" } },
		});

		expect(broken.status).toBe(500);
		const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
		expect(logged).not.toContain("customer@example.com");
		spies.forEach((spy) => spy.mockRestore());
	});

	it("扱わない種類の通知は受け取って終わる", async () => {
		const unknown = await sendWebhook({ type: "subscription.past_due", data: {} });
		expect(unknown.status).toBe(202);
		expect(await storedSubscription()).toBeUndefined();
	});

	it("同じ通知が重ねて届いても結果は変わらない", async () => {
		await notify("subscription.active");
		const first = await storedSubscription();
		const res = await notify("subscription.active");

		expect(res.status).toBe(202);
		expect(await db.select().from(subscription)).toHaveLength(1);
		expect((await storedSubscription())!.updatedAt).toEqual(first!.updatedAt);
	});

	it("古い通知が後から届いても巻き戻さない", async () => {
		await notify("subscription.revoked", {
			status: "canceled",
			endedAt: day(-1),
			modifiedAt: at("2026-03-01"),
		});
		await notify("subscription.updated", {
			status: "active",
			modifiedAt: at("2026-02-01"),
		});

		expect((await me()).plan).toBe("free");
		expect((await storedSubscription())!.status).toBe("canceled");
	});

	it("解約予約中は期間の終わりまで pro、過ぎたら通知が無くても free", async () => {
		await notify("subscription.canceled", {
			cancelAtPeriodEnd: true,
			currentPeriodEnd: day(3),
		});
		expect(await me()).toMatchObject({ plan: "pro", cancelAtPeriodEnd: true });

		await notify("subscription.updated", {
			cancelAtPeriodEnd: true,
			currentPeriodEnd: day(-1),
			modifiedAt: at("2026-03-01"),
		});
		expect((await me()).plan).toBe("free");
	});

	it("即時に打ち切られたサブスクは、請求期間が残っていても free", async () => {
		await notify("subscription.active");
		await notify("subscription.revoked", {
			status: "canceled",
			endedAt: day(-0.001),
			currentPeriodEnd: day(20),
			modifiedAt: at("2026-03-01"),
		});

		expect(await me()).toMatchObject({ plan: "free", status: "canceled" });
	});

	it("past_due の間は pro のまま、unpaid になったら free", async () => {
		await notify("subscription.updated", {
			status: "past_due",
			currentPeriodEnd: day(-2),
		});
		expect(await me()).toMatchObject({ plan: "pro", status: "past_due" });

		await notify("subscription.updated", {
			status: "unpaid",
			modifiedAt: at("2026-03-01"),
		});
		expect((await me()).plan).toBe("free");
	});

	it("契約し直した後に、前のサブスクの終了通知が届いても pro のまま", async () => {
		await notify("subscription.active", {
			id: "sub-new",
			modifiedAt: at("2026-02-01"),
		});
		await notify("subscription.revoked", {
			id: "sub-old",
			status: "canceled",
			endedAt: day(-1),
			modifiedAt: at("2026-03-01"),
		});

		expect((await me()).plan).toBe("pro");
		expect((await storedSubscription())!.polarSubscriptionId).toBe("sub-new");
	});

	it("終了通知の後に、それより古い時刻の新しいサブスクが届いても pro になる", async () => {
		await notify("subscription.revoked", {
			id: "sub-old",
			status: "canceled",
			endedAt: day(-1),
			modifiedAt: at("2026-03-01"),
		});
		await notify("subscription.active", {
			id: "sub-new",
			modifiedAt: at("2026-02-01"),
		});

		expect((await me()).plan).toBe("pro");
	});

	it("別の商品のサブスクは pro にしない", async () => {
		await notify("subscription.active", { productId: "prod-other" });
		expect((await me()).plan).toBe("free");
	});

	it("対応するユーザーがいない通知は受け取って捨てる", async () => {
		const deleted = await notify("subscription.active", { userId: "deleted-user" });
		const unlinked = await notify("subscription.active", { userId: null });

		expect(deleted.status).toBe(202);
		expect(unlinked.status).toBe(202);
		expect(await db.select().from(subscription)).toHaveLength(0);
	});

	it("課金が未設定なら503を返して再送に任せる", async () => {
		const res = await request(
			"/api/webhooks/polar",
			{ method: "POST", body: "{}" },
			{ ...env, POLAR_WEBHOOK_SECRET: "" },
		);
		expect(res.status).toBe(503);
	});
});

describe("GET /api/v1/billing/me", () => {
	it("未認証は401", async () => {
		const res = await request("/api/v1/billing/me");
		expect(res.status).toBe(401);
	});

	it("free の上限と使用量を返す", async () => {
		await db.insert(wordSet).values({ id: "me-set", userId, name: "set" });
		await db.insert(word).values({ id: "me-word", userId, wordSetId: "me-set", text: "a" });
		await db.insert(aiUsage).values({ userId, month: usageMonth(), count: 7 });

		expect(await me()).toEqual({
			billingEnabled: true,
			plan: "free",
			status: null,
			currentPeriodEnd: null,
			cancelAtPeriodEnd: false,
			limits: { sets: 3, words: 500, aiCompletionsPerMonth: 100 },
			usage: { sets: 1, words: 1, aiCompletionsThisMonth: 7 },
		});
	});

	it("課金が未設定なら上限なしで返す", async () => {
		const res = await call("GET", "/api/v1/billing/me", undefined, {
			...env,
			POLAR_PRO_PRODUCT_ID: "",
		});

		expect(await res.json()).toMatchObject({
			billingEnabled: false,
			plan: "free",
			limits: { sets: null, words: null, aiCompletionsPerMonth: null },
		});
	});
});

describe("POST /api/v1/sets の上限", () => {
	const createSet = (name: string, bindings = env) =>
		call("POST", "/api/v1/sets", { name }, bindings);

	it("free は3つまで。4つめは402で上限を伝える", async () => {
		for (const name of ["a", "b", "c"]) {
			expect((await createSet(name)).status).toBe(201);
		}
		const res = await createSet("d");

		expect(res.status).toBe(402);
		expect(await res.json()).toEqual({
			error: "limit_exceeded",
			limit: "sets",
			plan: "free",
			max: 3,
		});
		expect(await db.select().from(wordSet)).toHaveLength(3);
	});

	it("同時に作っても上限を超えない", async () => {
		const results = await Promise.all(
			["a", "b", "c", "d", "e", "f"].map((name) => createSet(name)),
		);

		const created = results.filter((res) => res.status === 201).length;
		expect(created).toBeLessThanOrEqual(3);
		expect(results.filter((res) => res.status === 402)).toHaveLength(6 - created);
		expect(await db.select().from(wordSet)).toHaveLength(created);
		// 作成中の枠が残らないので、空いた分はまた作れる
		for (let count = created; count < 3; count++) {
			expect((await createSet("later")).status).toBe(201);
		}
	});

	it("pro は上限がない", async () => {
		await notify("subscription.active");
		for (const name of ["a", "b", "c", "d"]) {
			expect((await createSet(name)).status).toBe(201);
		}
	});

	it("課金が未設定なら上限を適用しない", async () => {
		const disabled = { ...env, POLAR_ACCESS_TOKEN: "" };
		for (const name of ["a", "b", "c", "d"]) {
			expect((await createSet(name, disabled)).status).toBe(201);
		}
	});
});

describe("GET /api/v1/billing/plans", () => {
	const product = {
		recurringInterval: "month",
		recurringIntervalCount: 1,
		prices: [
			{ amountType: "fixed", isArchived: true, priceAmount: 100, priceCurrency: "jpy" },
			{ amountType: "fixed", isArchived: false, priceAmount: 500, priceCurrency: "jpy" },
		],
	};

	it("商品の価格を返し、2回目はキャッシュを使う", async () => {
		polar.products.get.mockResolvedValue(product);
		const expected = {
			pro: { priceAmount: 500, priceCurrency: "jpy", recurringInterval: "month" },
		};

		expect(await (await call("GET", "/api/v1/billing/plans")).json()).toEqual(expected);
		expect(await (await call("GET", "/api/v1/billing/plans")).json()).toEqual(expected);
		expect(polar.products.get).toHaveBeenCalledTimes(1);
		expect(polar.products.get).toHaveBeenCalledWith({ id: PRO_PRODUCT_ID });
	});

	it("ログインしていなくても価格を返し、ほかの課金 API は閉じたままにする", async () => {
		polar.products.get.mockResolvedValue(product);

		const res = await request("/api/v1/billing/plans", {}, env);
		expect(res.status).toBe(200);
		expect(((await res.json()) as Json).pro.priceAmount).toBe(500);
		expect((await request("/api/v1/billing/me", {}, env)).status).toBe(401);
	});

	it("取得に失敗したら null を返し、1分だけ覚えて Polar に問い合わせ直さない", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		vi.useFakeTimers({ toFake: ["Date"] });
		polar.products.get.mockRejectedValueOnce(new Error("down"));
		polar.products.get.mockResolvedValue(product);
		const plans = async () => (await call("GET", "/api/v1/billing/plans")).json() as Promise<Json>;

		expect(await plans()).toEqual({ pro: null });
		expect(await plans()).toEqual({ pro: null });
		expect(polar.products.get).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(61_000);
		expect((await plans()).pro.priceAmount).toBe(500);
		vi.useRealTimers();
	});

	it("Polar が落ちている間に同時に呼ばれても、問い合わせは1回だけ", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		polar.products.get.mockImplementation(
			() => new Promise((_, reject) => setTimeout(() => reject(new Error("down")), 50)),
		);

		const responses = await Promise.all(
			Array.from({ length: 20 }, () => call("GET", "/api/v1/billing/plans")),
		);

		expect(responses.map((res) => res.status)).toEqual(Array(20).fill(200));
		expect(polar.products.get).toHaveBeenCalledTimes(1);
	});

	it("KV が使えなくても、価格は返す", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		polar.products.get.mockResolvedValue(product);
		const broken = {
			...env,
			MEANING_CACHE: {
				get: () => Promise.reject(new Error("kv down")),
				put: () => Promise.reject(new Error("kv down")),
			} as unknown as Bindings["MEANING_CACHE"],
		};

		const res = await request("/api/v1/billing/plans", {}, broken);

		expect(((await res.json()) as Json).pro.priceAmount).toBe(500);
	});

	it("同じ IP から呼べるのは1分に60回まで", async () => {
		vi.useFakeTimers({
			toFake: ["Date"],
			now: Math.floor(Date.now() / 60_000) * 60_000 + 5_000,
		});
		polar.products.get.mockResolvedValue(product);
		const from = (ip: string) =>
			request("/api/v1/billing/plans", { headers: { "cf-connecting-ip": ip } }, env);

		for (let i = 0; i < 60; i++) expect((await from("198.51.100.7")).status).toBe(200);
		const limited = await from("198.51.100.7");

		expect(limited.status).toBe(429);
		expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
		expect((await from("198.51.100.8")).status).toBe(200);
		vi.useRealTimers();
	});
});

describe("POST /api/v1/billing/checkout", () => {
	it("ユーザーIDを対応づけ、戻り先を web の設定画面に固定して URL を返す", async () => {
		polar.checkouts.create.mockResolvedValue({ url: "https://polar.sh/checkout/abc" });

		const res = await call(
			"POST",
			"/api/v1/billing/checkout?successUrl=https://evil.example.com",
		);

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ url: "https://polar.sh/checkout/abc" });
		expect(polar.checkouts.create).toHaveBeenCalledWith({
			products: [PRO_PRODUCT_ID],
			externalCustomerId: userId,
			customerEmail: "billing@example.com",
			customerName: "Billing User",
			successUrl: "https://web.example.com/settings?billing=success",
			returnUrl: "https://web.example.com/settings",
		});
	});

	it("契約中なら409で、決済画面を作らない", async () => {
		await notify("subscription.active");
		const res = await call("POST", "/api/v1/billing/checkout");

		expect(res.status).toBe(409);
		expect(polar.checkouts.create).not.toHaveBeenCalled();
	});

	it("課金や戻り先が未設定なら503", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		for (const missing of [{ POLAR_ACCESS_TOKEN: "" }, { WEB_ORIGIN: "" }]) {
			const res = await call("POST", "/api/v1/billing/checkout", undefined, {
				...env,
				...missing,
			});
			expect(res.status).toBe(503);
		}
		expect(polar.checkouts.create).not.toHaveBeenCalled();
	});
});

describe("POST /api/v1/billing/portal", () => {
	it("管理画面の URL を返す", async () => {
		polar.customerSessions.create.mockResolvedValue({
			customerPortalUrl: "https://polar.sh/portal/abc",
		});

		const res = await call("POST", "/api/v1/billing/portal");

		expect(await res.json()).toEqual({ url: "https://polar.sh/portal/abc" });
		expect(polar.customerSessions.create).toHaveBeenCalledWith({
			externalCustomerId: userId,
			returnUrl: "https://web.example.com/settings",
		});
	});

	it("顧客がいなければ404、Polar の障害は502", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		polar.customerSessions.create.mockRejectedValueOnce(
			Object.create(HTTPValidationError.prototype),
		);
		expect((await call("POST", "/api/v1/billing/portal")).status).toBe(404);

		polar.customerSessions.create.mockRejectedValueOnce(new Error("down"));
		expect((await call("POST", "/api/v1/billing/portal")).status).toBe(502);
	});
});

describe("cancelSubscriptionForUser", () => {
	it("Polar の顧客を消して解約し、手元の契約も消す", async () => {
		await notify("subscription.active");
		expect((await me()).plan).toBe("pro");

		await cancelSubscriptionForUser({ env, db }, userId);

		expect(polar.customers.deleteExternal).toHaveBeenCalledWith({
			externalId: userId,
			anonymize: true,
		});
		expect(await storedSubscription()).toBeUndefined();
		expect((await me()).plan).toBe("free");
	});

	it("顧客がいなくても成功する", async () => {
		polar.customers.deleteExternal.mockRejectedValue(
			Object.create(ResourceNotFound.prototype),
		);
		await expect(cancelSubscriptionForUser({ env, db }, userId)).resolves.toBeUndefined();
	});

	it("解約に失敗したら例外を投げ、契約は残す", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		await notify("subscription.active");
		polar.customers.deleteExternal.mockRejectedValue(new Error("down"));

		await expect(cancelSubscriptionForUser({ env, db }, userId)).rejects.toThrow();
		expect(await storedSubscription()).toBeDefined();
	});

	it("課金を使っていなければ Polar を呼ばない", async () => {
		await cancelSubscriptionForUser(
			{ env: { ...env, POLAR_ACCESS_TOKEN: "" }, db },
			userId,
		);
		await cancelSubscriptionForUser(
			{ env: { ...env, POLAR_WEBHOOK_SECRET: "" }, db },
			userId,
		);

		expect(polar.customers.deleteExternal).not.toHaveBeenCalled();
	});
});
