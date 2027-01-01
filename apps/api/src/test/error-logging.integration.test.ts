import { sql } from "drizzle-orm";
import { inspect } from "node:util";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorkerContext, type WorkerContext } from "./worker";

// 失敗したときのログと応答に、利用者の言葉・メールアドレス・DB の値が出ないことを確かめる。

// ライブラリが console へ直接書く分も含めて「実際に出力されるもの」を見たいので、
// アプリが読み込まれて出口の伏せ字を仕掛ける前に、出力先を差し替える。
const written = vi.hoisted(() => {
	const calls: unknown[][] = [];
	for (const method of ["log", "info", "warn", "error", "debug"] as const) {
		console[method] = (...args: unknown[]) => void calls.push(args);
	}
	return calls;
});

const SECRET_WORD = "ひみつの言葉";
const EMAIL = "leak-marker@example.com";
const PASSWORD = "leak-marker-password-1";
const NAME = "leak-marker-name";

let ctx: WorkerContext;

beforeAll(async () => {
	ctx = await createWorkerContext();
});

afterAll(async () => {
	await ctx.cleanup();
});

beforeEach(() => {
	written.length = 0;
});

// Error はそのまま並べると中身が消えるので、メッセージや付帯の値まで展開して調べる
const logged = () =>
	inspect(written, { depth: 10, breakLength: Infinity, maxStringLength: Infinity });

const expectNoSecrets = () => {
	const output = logged();
	expect(output).not.toContain(SECRET_WORD);
	expect(output).not.toContain("leak-marker");
	expect(output).not.toContain("Failed query");
	expect(output).not.toContain("params:");
};

const signUp = (email: string) => {
	const device = ctx.createDevice();
	return device
		.post("/api/auth/sign-up/email", { email, password: PASSWORD, name: NAME })
		.then((response) => ({ device, response }));
};

describe("API の失敗", () => {
	it("言葉の保存に失敗しても、種類・ルート・要求ID・呼び出し位置だけを残す", async () => {
		const { device } = await signUp("word-failure@example.com");
		const setResponse = await device.post("/api/v1/sets", { name: "英単語" });
		const { data } = (await setResponse.json()) as { data: { id: string } };
		await ctx.db.run(
			sql`CREATE TRIGGER fail_word BEFORE INSERT ON word BEGIN SELECT RAISE(ABORT, 'boom'); END`,
		);
		written.length = 0;

		const response = await device.post(
			`/api/v1/sets/${data.id}/words`,
			{ text: SECRET_WORD, meanings: [{ slot: 1, meaning: `${SECRET_WORD}の意味` }] },
			{ "cf-ray": "ray-word-failure" },
		);
		const body = await response.text();
		await ctx.db.run(sql`DROP TRIGGER fail_word`);

		expect(response.status).toBe(500);
		expect(body).toBe("Internal Server Error");
		expect(response.headers.get("x-request-id")).toBe("ray-word-failure");
		expect(logged()).toContain("request.failed");
		expect(logged()).toContain("ray-word-failure");
		expect(logged()).toContain("/api/v1/sets/:setId/words");
		expect(logged()).toContain("SQLITE_CONSTRAINT");
		expect(logged()).not.toContain(data.id);
		expectNoSecrets();
	});
});

describe("better-auth の中の失敗", () => {
	it("登録の保存に失敗しても、メールアドレスや名前を残さない", async () => {
		await ctx.db.run(
			sql`CREATE TRIGGER fail_user BEFORE INSERT ON user BEGIN SELECT RAISE(ABORT, 'boom'); END`,
		);
		written.length = 0;

		const { response } = await signUp(EMAIL);
		const body = await response.text();
		await ctx.db.run(sql`DROP TRIGGER fail_user`);

		expect(response.status).toBeGreaterThanOrEqual(400);
		expect(body).not.toContain("leak-marker");
		expect(logged()).toContain("auth.");
		expectNoSecrets();
	});

	it("ログインで DB が読めなくても、メールアドレスを残さない", async () => {
		await signUp(EMAIL);
		await ctx.db.run(sql`ALTER TABLE account RENAME TO account_away`);
		written.length = 0;

		const { response } = await ctx.signIn(EMAIL, PASSWORD);
		const body = await response.text();
		await ctx.db.run(sql`ALTER TABLE account_away RENAME TO account`);

		expect(response.status).toBe(500);
		expect(body).not.toContain("leak-marker");
		expect(logged()).toContain("request.failed");
		expectNoSecrets();
	});

	it("登録の無いメールアドレスへのログインは、宛先を残さない", async () => {
		written.length = 0;

		const { response } = await ctx.signIn("leak-marker-nobody@example.com", PASSWORD);

		expect(response.status).toBe(401);
		expect(logged()).toContain("User not found");
		expectNoSecrets();
	});
});
