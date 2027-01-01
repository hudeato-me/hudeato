import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { aiUsage, subscription, user, word, wordSet } from "../../db";
import { createBillingEnv } from "../../test/billing";
import { createTestDb } from "../../test/helpers";
import { createTestContext, type TestContext } from "../../test/setup";
import type { BillingContext } from "./config";
import {
	assertCanCreateWord,
	PlanLimitError,
	releaseAiCompletion,
	reserveAiCompletion,
	usageMonth,
} from "./limits";

let ctx: TestContext & { _applyMigrations: () => Promise<void> };
let db: ReturnType<typeof createTestDb>;
let billing: BillingContext;
let closeRedis: () => Promise<void>;

const userId = "limit-user";
const proUserId = "limit-pro-user";
const now = new Date("2026-05-31T23:59:59Z");
const month = "2026-05";

const usedThisMonth = async (id = userId, target = month) =>
	(
		await db.query.aiUsage.findFirst({
			where: and(eq(aiUsage.userId, id), eq(aiUsage.month, target)),
		})
	)?.count ?? 0;

beforeAll(async () => {
	ctx = createTestContext() as TestContext & {
		_applyMigrations: () => Promise<void>;
	};
	await ctx._applyMigrations();
	db = createTestDb(ctx);
	const created = await createBillingEnv(ctx);
	billing = { env: created.env, db };
	closeRedis = created.closeRedis;

	await db.insert(user).values([
		{ id: userId, name: "Free", email: "limit@example.com" },
		{ id: proUserId, name: "Pro", email: "limit-pro@example.com" },
	]);
	await db.insert(subscription).values({
		userId: proUserId,
		plan: "pro",
		status: "active",
	});
});

afterAll(async () => {
	await closeRedis();
	ctx.cleanup();
});

beforeEach(async () => {
	await db.delete(aiUsage);
	await db.delete(wordSet);
});

describe("reserveAiCompletion", () => {
	it("UTC の暦月で数える", () => {
		expect(usageMonth(now)).toBe(month);
		expect(usageMonth(new Date("2026-06-01T08:59:00+09:00"))).toBe(month);
	});

	it("1回ずつ数え、上限に達したら PlanLimitError", async () => {
		await db.insert(aiUsage).values({ userId, month, count: 99 });

		await expect(reserveAiCompletion(billing, userId, now)).resolves.toEqual({
			userId,
			month,
		});
		const error = await reserveAiCompletion(billing, userId, now).catch((e) => e);

		expect(error).toBeInstanceOf(PlanLimitError);
		expect(error.status).toBe(402);
		expect(error.body).toEqual({
			error: "limit_exceeded",
			limit: "aiCompletions",
			plan: "free",
			max: 100,
		});
		expect(await usedThisMonth()).toBe(100);
	});

	it("同時に呼んでも上限を超えない", async () => {
		await db.insert(aiUsage).values({ userId, month, count: 97 });

		const results = await Promise.allSettled(
			Array.from({ length: 10 }, () => reserveAiCompletion(billing, userId, now)),
		);

		expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
		expect(await usedThisMonth()).toBe(100);
	});

	it("返した分はまた使える。月をまたいでも確保した月に返す", async () => {
		const reservation = await reserveAiCompletion(billing, userId, now);
		await reserveAiCompletion(billing, userId, new Date("2026-06-01T00:00:00Z"));

		await releaseAiCompletion(billing, reservation);

		expect(await usedThisMonth()).toBe(0);
		expect(await usedThisMonth(userId, "2026-06")).toBe(1);
		// 二重に返しても負にはならない
		await releaseAiCompletion(billing, reservation);
		expect(await usedThisMonth()).toBe(0);
	});

	it("pro は2000回まで", async () => {
		await db.insert(aiUsage).values({ userId: proUserId, month, count: 100 });
		await reserveAiCompletion(billing, proUserId, now);
		expect(await usedThisMonth(proUserId)).toBe(101);

		await db.update(aiUsage).set({ count: 2000 });
		await expect(reserveAiCompletion(billing, proUserId, now)).rejects.toMatchObject({
			body: { plan: "pro", max: 2000 },
		});
	});

	it("課金が未設定なら数えない", async () => {
		const disabled = { ...billing, env: { ...billing.env, POLAR_ACCESS_TOKEN: "" } };

		await expect(reserveAiCompletion(disabled, userId, now)).resolves.toBeNull();
		await releaseAiCompletion(disabled, null);
		expect(await usedThisMonth()).toBe(0);
	});
});

describe("assertCanCreateWord", () => {
	const fillWords = async (count: number) => {
		await db.insert(wordSet).values({ id: "limit-set", userId, name: "set" });
		await db.insert(word).values(
			Array.from({ length: count }, (_, index) => ({
				id: `limit-word-${index}`,
				userId,
				wordSetId: "limit-set",
				text: `w${index}`,
			})),
		);
	};

	it("残り1枠を同時に取り合っても、通るのは1件まで", async () => {
		await fillWords(499);

		const results = await Promise.allSettled([
			assertCanCreateWord(billing, userId),
			assertCanCreateWord(billing, userId),
			assertCanCreateWord(billing, userId),
		]);
		const passed = results.filter((r) => r.status === "fulfilled");

		expect(passed).toHaveLength(1);
		for (const result of passed) await result.value();
		// 枠を返した後は、また1件通る
		const release = await assertCanCreateWord(billing, userId);
		await release();
	});

	it("500件あれば PlanLimitError", async () => {
		await fillWords(500);

		await expect(assertCanCreateWord(billing, userId)).rejects.toMatchObject({
			body: { limit: "words", max: 500 },
		});
	});
});
