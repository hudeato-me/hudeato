import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { aiUsage, passkey, subscription, user, word, wordSet } from "../db";
import { getRedis } from "../lib/redis/redis";
import { beforeDeleteHooks, deleteUserImages } from "../modules/account/service";
import { waitForSessionCacheToExpire } from "./session-cache";
import { createWorkerContext, type WorkerContext } from "./worker";

let ctx: WorkerContext;

beforeAll(async () => {
	ctx = await createWorkerContext();
});

afterAll(async () => {
	await ctx.cleanup();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("オンボーディング", () => {
	it("登録した直後は未完了で、完了させると同じ端末のセッションにすぐ反映される", async () => {
		const { device } = await ctx.signUp("onboarding@example.com");
		expect((await device.session())?.user.onboardingCompletedAt).toBeNull();

		const response = await device.post("/api/v1/onboarding/complete");
		expect(response.status).toBe(200);
		const { onboardingCompletedAt } = (await response.json()) as {
			onboardingCompletedAt: string;
		};

		expect((await device.session())?.user.onboardingCompletedAt).toBe(
			onboardingCompletedAt,
		);
		// 何度呼んでも最初の時刻を保つ
		const again = await device.post("/api/v1/onboarding/complete");
		expect(await again.json()).toEqual({ onboardingCompletedAt });
	});

	it("ほかの端末のセッションにも、写しが切れたあとに届く", async () => {
		const { device, email } = await ctx.signUp("two-devices@example.com");
		const { device: other } = await ctx.signIn(email);
		await device.post("/api/v1/onboarding/complete");

		waitForSessionCacheToExpire();
		expect((await other.session())?.user.onboardingCompletedAt).toEqual(
			expect.any(String),
		);
	});

	it("利用者が自分で書き換えることはできない", async () => {
		const { device, userId } = await ctx.signUp("tamper@example.com");
		await device.post("/api/auth/update-user", {
			name: "改名",
			onboardingCompletedAt: new Date().toISOString(),
		});

		const [row] = await ctx.db.select().from(user).where(eq(user.id, userId));
		expect(row.onboardingCompletedAt).toBeNull();
	});

	it("この項目ができる前に保管したセッションは、完了済みとして読む", async () => {
		const { device } = await ctx.signUp("legacy@example.com");
		const session = await device.session();
		const redis = getRedis({
			upstashRedisRestUrl: ctx.env.UPSTASH_REDIS_REST_URL,
			upstashRedisRestToken: ctx.env.UPSTASH_REDIS_REST_TOKEN,
		});
		const key = `auth:${session!.session.token}`;
		const stored = await redis.get<{ user: Record<string, unknown> }>(key);
		delete stored!.user.onboardingCompletedAt;
		await redis.set(key, JSON.stringify(stored));

		waitForSessionCacheToExpire();
		const legacy = await device.session();
		expect(legacy?.user.onboardingCompletedAt).toBe(legacy?.user.createdAt);
	});
});

describe("アカウント削除", () => {
	const imageForm = () => {
		const form = new FormData();
		form.append("image", new File(["png"], "a.png", { type: "image/png" }));
		return form;
	};

	// 画像と、ユーザーに紐づく行を一通り持つ利用者を作る
	const createUserWithData = async (email: string) => {
		const account = await ctx.signUp(email);
		const { userId } = account;
		await account.device.post("/api/v1/upload", imageForm());
		await account.device.post("/api/v1/upload", imageForm());
		await ctx.db.insert(wordSet).values({ id: `set-${userId}`, userId, name: "英単語" });
		await ctx.db.insert(word).values({
			id: `word-${userId}`,
			userId,
			wordSetId: `set-${userId}`,
			text: "petrichor",
		});
		await ctx.db.insert(passkey).values({
			id: `passkey-${userId}`,
			userId,
			publicKey: "key",
			credentialID: `credential-${userId}`,
			counter: 0,
			deviceType: "singleDevice",
			backedUp: false,
		});
		await ctx.db.insert(subscription).values({ userId, status: "active" });
		await ctx.db.insert(aiUsage).values({ userId, month: "2027-01" });
		return account;
	};

	const imagesOf = async (userId: string) =>
		(await ctx.env.IMAGES_BUCKET.list({ prefix: `users/${userId}/` })).objects;

	const rowsOf = async (userId: string) => ({
		user: (await ctx.db.select().from(user).where(eq(user.id, userId))).length,
		wordSet: (await ctx.db.select().from(wordSet).where(eq(wordSet.userId, userId))).length,
		word: (await ctx.db.select().from(word).where(eq(word.userId, userId))).length,
		passkey: (await ctx.db.select().from(passkey).where(eq(passkey.userId, userId))).length,
		subscription: (await ctx.db.select().from(subscription).where(eq(subscription.userId, userId))).length,
		aiUsage: (await ctx.db.select().from(aiUsage).where(eq(aiUsage.userId, userId))).length,
	});

	const NOTHING = { user: 0, wordSet: 0, word: 0, passkey: 0, subscription: 0, aiUsage: 0 };
	const EVERYTHING = { user: 1, wordSet: 1, word: 1, passkey: 1, subscription: 1, aiUsage: 1 };

	it("自分の画像とデータだけが消え、ほかの端末もログインできなくなる", async () => {
		const target = await createUserWithData("delete-me@example.com");
		const bystander = await createUserWithData("keep-me@example.com");
		const { device: other } = await ctx.signIn(target.email);
		expect(await imagesOf(target.userId)).toHaveLength(2);

		const response = await target.device.post("/api/auth/delete-user", {
			password: target.password,
		});

		expect(response.status).toBe(200);
		expect(await imagesOf(target.userId)).toHaveLength(0);
		expect(await rowsOf(target.userId)).toEqual(NOTHING);
		expect(await imagesOf(bystander.userId)).toHaveLength(2);
		expect(await rowsOf(bystander.userId)).toEqual(EVERYTHING);
		expect((await target.device.send("/api/v1/sets")).status).toBe(401);

		waitForSessionCacheToExpire();
		expect((await other.send("/api/v1/sets")).status).toBe(401);
	});

	it("パスワードが違えば何も消さない", async () => {
		const target = await createUserWithData("wrong-password@example.com");

		const response = await target.device.post("/api/auth/delete-user", {
			password: "not-the-password",
		});

		expect(response.status).toBe(400);
		expect(await imagesOf(target.userId)).toHaveLength(2);
		expect(await rowsOf(target.userId)).toEqual(EVERYTHING);
	});

	it("削除前の処理が失敗したら、何も消さずに中止する", async () => {
		const target = await createUserWithData("hook-failure@example.com");
		const hook = vi.fn(async () => {
			throw new Error("解約に失敗");
		});
		beforeDeleteHooks.push(hook);
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

		const response = await target.device.post("/api/auth/delete-user", {
			password: target.password,
		});

		beforeDeleteHooks.splice(beforeDeleteHooks.indexOf(hook), 1);
		consoleError.mockRestore();
		expect(hook).toHaveBeenCalledWith(
			expect.objectContaining({ userId: target.userId }),
		);
		expect(response.status).toBe(500);
		expect(await imagesOf(target.userId)).toHaveLength(2);
		expect(await rowsOf(target.userId)).toEqual(EVERYTHING);
	});

	it("一覧が何ページに分かれても画像を残さない", async () => {
		const keys = new Set(["users/a/1", "users/a/2", "users/a/3", "users/b/1"]);
		const bucket = {
			list: async ({ prefix }: { prefix: string }) => {
				const matched = [...keys].filter((key) => key.startsWith(prefix));
				return {
					objects: matched.slice(0, 2).map((key) => ({ key })),
					truncated: matched.length > 2,
				};
			},
			delete: async (targets: string[]) => {
				for (const key of targets) keys.delete(key);
			},
		};

		await deleteUserImages(bucket as unknown as typeof ctx.env.IMAGES_BUCKET, "a");

		expect([...keys]).toEqual(["users/b/1"]);
	});
});
