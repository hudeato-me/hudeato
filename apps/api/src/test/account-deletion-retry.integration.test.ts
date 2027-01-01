import { ResourceNotFound } from "@polar-sh/sdk/models/errors/resourcenotfound";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { account, subscription, user, word, wordSet } from "../db";
import { createWorkerContext, type WorkerContext } from "./worker";

// 解約だけ済んで削除が途中で失敗しても、もう一度押せば最後まで進むことを確かめる。

const polar = vi.hoisted(() => ({
	customers: { deleteExternal: vi.fn() },
}));

vi.mock("../modules/billing/polar-client", () => ({
	createPolarClient: () => polar,
}));

let ctx: WorkerContext;

beforeAll(async () => {
	ctx = await createWorkerContext({
		POLAR_ACCESS_TOKEN: "polar-test-token",
		POLAR_WEBHOOK_SECRET: "polar-test-secret",
		POLAR_PRO_PRODUCT_ID: "prod-pro",
	});
});

afterAll(async () => {
	await ctx.cleanup();
});

beforeEach(() => {
	// 2回目の解約は、Polar にもう顧客がいないという答えになる
	polar.customers.deleteExternal.mockReset();
	polar.customers.deleteExternal.mockResolvedValueOnce(undefined);
	polar.customers.deleteExternal.mockRejectedValue(
		new ResourceNotFound(
			{ error: "ResourceNotFound", detail: "Not found" },
			{
				response: new Response(null, { status: 404 }),
				request: new Request("https://sandbox-api.polar.sh"),
				body: "",
			},
		),
	);
});

const createSubscriber = async (email: string) => {
	const created = await ctx.signUp(email);
	const { userId } = created;
	await ctx.db.insert(wordSet).values({ id: `set-${userId}`, userId, name: "英単語" });
	await ctx.db
		.insert(word)
		.values({ id: `word-${userId}`, userId, wordSetId: `set-${userId}`, text: "petrichor" });
	await ctx.db.insert(subscription).values({ userId, status: "active" });
	return created;
};

const remaining = async (userId: string) => ({
	user: (await ctx.db.select().from(user).where(eq(user.id, userId))).length,
	password: (await ctx.db.select().from(account).where(eq(account.userId, userId))).length,
	word: (await ctx.db.select().from(word).where(eq(word.userId, userId))).length,
	subscription: (await ctx.db.select().from(subscription).where(eq(subscription.userId, userId)))
		.length,
});

const pressDelete = async (target: Awaited<ReturnType<typeof createSubscriber>>) => {
	const errors = vi.spyOn(console, "error").mockImplementation(() => {});
	const response = await target.device.post("/api/auth/delete-user", {
		password: target.password,
	});
	errors.mockRestore();
	return response.status;
};

const NOTHING = { user: 0, password: 0, word: 0, subscription: 0 };

describe("解約のあとで削除が失敗したとき", () => {
	it("画像の削除に失敗しても、もう一度押せば最後まで消える", async () => {
		const target = await createSubscriber("image-failure@example.com");
		const bucket = ctx.env.IMAGES_BUCKET;
		const list = vi.spyOn(bucket, "list").mockRejectedValueOnce(new Error("R2 down"));

		expect(await pressDelete(target)).toBe(500);
		expect(await remaining(target.userId)).toEqual({
			user: 1,
			password: 1,
			word: 1,
			subscription: 0,
		});

		expect(await pressDelete(target)).toBe(200);
		expect(await remaining(target.userId)).toEqual(NOTHING);
		list.mockRestore();
	});

	it("利用者の行を消せなくても、パスワードは残り、もう一度押せば消える", async () => {
		const target = await createSubscriber("row-failure@example.com");
		await ctx.db.run(
			sql`CREATE TRIGGER fail_user_delete BEFORE DELETE ON user BEGIN SELECT RAISE(ABORT, 'boom'); END`,
		);

		const first = await pressDelete(target);
		await ctx.db.run(sql`DROP TRIGGER fail_user_delete`);

		expect(first).toBe(500);
		expect(await remaining(target.userId)).toMatchObject({ user: 1, password: 1, word: 1 });
		expect(await pressDelete(target)).toBe(200);
		expect(await remaining(target.userId)).toEqual(NOTHING);
		expect((await target.device.send("/api/v1/sets")).status).toBe(401);
	});
});
