import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { waitForSessionCacheToExpire } from "./session-cache";
import {
	createWorkerContext,
	WEB_ORIGIN,
	type WorkerContext,
} from "./worker";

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

const authConfig = async (context: WorkerContext) =>
	(await context.request("/api/auth-config")).json();

describe("GET /api/auth-config", () => {
	it("ログインしていなくても、設定が揃っている手段だけを返す", async () => {
		expect(await authConfig(ctx)).toEqual({
			google: false,
			passkey: true,
			passwordReset: true,
		});
	});

	it("差出人が無ければ再設定を出さず、Google は2つ揃ったときだけ出す", async () => {
		const partial = await createWorkerContext({
			EMAIL_FROM: "",
			GOOGLE_CLIENT_ID: "id",
		});
		const full = await createWorkerContext({
			GOOGLE_CLIENT_ID: "id",
			GOOGLE_CLIENT_SECRET: "secret",
		});

		expect(await authConfig(partial)).toMatchObject({
			google: false,
			passwordReset: false,
		});
		expect(await authConfig(full)).toMatchObject({ google: true });

		await partial.cleanup();
		await full.cleanup();
	});
});

describe("Google ログイン", () => {
	it("認可画面の URL を、API の callback を戻り先にして返す", async () => {
		const google = await createWorkerContext({
			GOOGLE_CLIENT_ID: "client-id",
			GOOGLE_CLIENT_SECRET: "client-secret",
		});

		const response = await google.createDevice().post("/api/auth/sign-in/social", {
			provider: "google",
			callbackURL: `${WEB_ORIGIN}/dashboard`,
		});

		const { url } = (await response.json()) as { url: string };
		const authorization = new URL(url);
		expect(authorization.hostname).toBe("accounts.google.com");
		expect(authorization.searchParams.get("redirect_uri")).toBe(
			"http://localhost:8787/api/auth/callback/google",
		);
		await google.cleanup();
	});
});

describe("パスキー", () => {
	it("rpID は Web のホスト名になる", async () => {
		const { device } = await ctx.signUp("passkey@example.com");

		const register = await device.send("/api/auth/passkey/generate-register-options");
		const authenticate = await device.send(
			"/api/auth/passkey/generate-authenticate-options",
		);

		expect(await register.json()).toMatchObject({
			rp: { id: "localhost", name: "hudeato" },
		});
		expect(await authenticate.json()).toMatchObject({ rpId: "localhost" });
	});

	it("公開環境では WEB_ORIGIN が無くても API の URL から rpID を決める", async () => {
		const deployed = await createWorkerContext({
			ENVIRONMENT: "preview",
			BETTER_AUTH_BASE_URL: "https://pr-1.example.com/api/auth",
			WEB_ORIGIN: undefined,
		});

		const response = await deployed.request(
			"/api/auth/passkey/generate-authenticate-options",
		);

		expect(await response.json()).toMatchObject({ rpId: "pr-1.example.com" });
		await deployed.cleanup();
	});
});

describe("パスワードの再設定", () => {
	const requestReset = (context: WorkerContext, email: string) =>
		context.createDevice().post("/api/auth/request-password-reset", {
			email,
			redirectTo: `${WEB_ORIGIN}/reset-password`,
		});

	it("登録の有無で応答を変えず、メールは登録がある相手にだけ送る", async () => {
		await ctx.signUp("known@example.com");
		ctx.emails.length = 0;

		const known = await requestReset(ctx, "known@example.com");
		const unknown = await requestReset(ctx, "unknown@example.com");
		await Promise.all(ctx.background);

		expect(known.status).toBe(200);
		expect(unknown.status).toBe(known.status);
		expect(await unknown.json()).toEqual(await known.json());
		expect(ctx.emails).toHaveLength(1);
		expect(ctx.emails[0]).toMatchObject({
			to: "known@example.com",
			from: { email: "noreply@example.com", name: "hudeato" },
			subject: "パスワードの再設定（hudeato）",
		});
		expect(ctx.emails[0].html).toContain("60分");
	});

	it("メールのリンクから新しいパスワードを決めると、古いログインは切れる", async () => {
		const { device, email, password } = await ctx.signUp("reset@example.com");
		ctx.emails.length = 0;
		await requestReset(ctx, email);
		await Promise.all(ctx.background);

		const link = new URL(ctx.emails[0].text.match(/https?:\/\/\S+/)![0]);
		const redirect = await ctx.request(`${link.pathname}${link.search}`);
		const destination = new URL(redirect.headers.get("location")!);
		expect(destination.origin + destination.pathname).toBe(
			`${WEB_ORIGIN}/reset-password`,
		);

		const reset = await ctx.createDevice().post("/api/auth/reset-password", {
			newPassword: "brand-new-password",
			token: destination.searchParams.get("token"),
		});

		expect(reset.status).toBe(200);
		expect((await ctx.signIn(email, password)).response.status).toBe(401);
		expect((await ctx.signIn(email, "brand-new-password")).response.status).toBe(200);
		waitForSessionCacheToExpire();
		expect((await device.send("/api/v1/sets")).status).toBe(401);
	});

	it("送信に失敗しても応答は同じで、宛先はログに残さない", async () => {
		const failing = await createWorkerContext({
			EMAIL: {
				send: async () => {
					throw Object.assign(new Error("secret@example.com は拒否された"), {
						code: "E_DELIVERY_FAILED",
					});
				},
			},
		});
		await failing.signUp("secret@example.com");
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

		const response = await requestReset(failing, "secret@example.com");
		await Promise.all(failing.background);

		expect(response.status).toBe(200);
		expect(consoleError.mock.calls.flat().join(" ")).toContain("E_DELIVERY_FAILED");
		expect(consoleError.mock.calls.flat().join(" ")).not.toContain("secret@");
		consoleError.mockRestore();
		await failing.cleanup();
	});
});

describe("レート制限", () => {
	const attemptSignIn = (ip: string) =>
		ctx.createDevice().post(
			"/api/auth/sign-in/email",
			{ email: "nobody@example.com", password: "wrong-password" },
			{ "cf-connecting-ip": ip },
		);

	it("同じ IP からのログインの試行は、1分に10回まで", async () => {
		for (let i = 0; i < 10; i++) {
			expect((await attemptSignIn("198.51.100.1")).status).toBe(401);
		}

		expect((await attemptSignIn("198.51.100.1")).status).toBe(429);
		// ほかの IP は巻き込まない
		expect((await attemptSignIn("198.51.100.2")).status).toBe(401);
	});

	it("再設定メールの依頼は、1分に3回まで", async () => {
		const device = ctx.createDevice();
		const attempt = () =>
			device.post("/api/auth/request-password-reset", {
				email: "nobody@example.com",
			});

		for (let i = 0; i < 3; i++) expect((await attempt()).status).toBe(200);

		expect((await attempt()).status).toBe(429);
	});

	it("セッションの確認は数えない", async () => {
		const { device } = await ctx.signUp("busy@example.com");

		for (let i = 0; i < 120; i++) {
			expect((await device.send("/api/auth/get-session")).status).toBe(200);
		}
	});
});

describe("セッションの写し", () => {
	it("ログアウトした Cookie を使い回しても、60秒を過ぎると通らない", async () => {
		const { device } = await ctx.signUp("cache@example.com");
		const stolen = new Map(device.cookies);
		await device.post("/api/auth/sign-out", {});
		const replay = ctx.createDevice();
		for (const [name, value] of stolen) replay.cookies.set(name, value);

		expect((await replay.send("/api/v1/sets")).status).toBe(200);
		waitForSessionCacheToExpire();
		expect((await replay.send("/api/v1/sets")).status).toBe(401);
	});
});
