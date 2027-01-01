import { betterAuth } from "better-auth";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuthOptions } from "../lib/auth/better-auth-config";
import {
	isAllowedExtensionOrigin,
	isAllowedWebOrigin,
	type OriginEnv,
} from "../lib/auth/origins";
import type { Bindings } from "../types";
import { createTestContext } from "./setup";
import { createWorkerContext, type WorkerContext } from "./worker";

const EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop";
const DEPLOYED_WEB = "https://hudeato.example.com";

const development: OriginEnv = {
	ENVIRONMENT: "development",
	BETTER_AUTH_BASE_URL: "http://localhost:8787",
};
const production: OriginEnv = {
	ENVIRONMENT: "production",
	BETTER_AUTH_BASE_URL: `${DEPLOYED_WEB}/api/auth`,
	DEV_ALLOWED_ORIGINS: "https://device.example.net/",
};

describe("許可するオリジン", () => {
	it.each([
		"http://localhost:3000",
		"http://192.168.1.10:3000",
		"http://10.0.0.5:5173",
	])("開発中は %s を許可し、公開環境では断る", (origin) => {
		expect(isAllowedWebOrigin(origin, development)).toBe(true);
		expect(isAllowedWebOrigin(origin, production)).toBe(false);
		expect(isAllowedWebOrigin(origin, { ...production, ENVIRONMENT: "preview" })).toBe(false);
	});

	it("ENVIRONMENT の設定が漏れていても、https の公開先では開発用を許可しない", () => {
		const misconfigured = { ...production, ENVIRONMENT: "development" };

		expect(isAllowedWebOrigin("http://localhost:3000", misconfigured)).toBe(false);
	});

	it("公開環境で許可するのは設定したオリジンだけ", () => {
		expect(isAllowedWebOrigin(DEPLOYED_WEB, production)).toBe(true);
		expect(isAllowedWebOrigin("https://device.example.net", production)).toBe(true);
		expect(isAllowedWebOrigin("https://evil.example.com", production)).toBe(false);
	});

	it("拡張機能は EXTENSION_IDS で絞り、未設定なら開発中だけ通す", () => {
		const origin = `chrome-extension://${EXTENSION_ID}`;
		const other = `chrome-extension://${"p".repeat(32)}`;

		expect(isAllowedExtensionOrigin(origin, development)).toBe(true);
		expect(isAllowedExtensionOrigin(origin, production)).toBe(false);
		expect(isAllowedExtensionOrigin(origin, { ...production, EXTENSION_IDS: EXTENSION_ID })).toBe(true);
		expect(isAllowedExtensionOrigin(other, { ...development, EXTENSION_IDS: EXTENSION_ID })).toBe(false);
		expect(isAllowedExtensionOrigin("https://evil.example.com", development)).toBe(false);
	});
});

describe("公開環境の API", () => {
	let ctx: WorkerContext;
	let cookie: string;

	beforeAll(async () => {
		ctx = await createWorkerContext({
			ENVIRONMENT: "preview",
			WEB_ORIGIN: DEPLOYED_WEB,
			EXTENSION_IDS: EXTENSION_ID,
		});
		const { device } = await ctx.signUp("csrf@example.com");
		cookie = [...device.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
	});

	afterAll(async () => {
		await ctx.cleanup();
	});

	const createSet = (origin: string | null) =>
		ctx.request("/api/v1/sets", {
			method: "POST",
			headers: {
				Cookie: cookie,
				"Content-Type": "application/json",
				...(origin ? { Origin: origin } : {}),
			},
			body: JSON.stringify({ name: "英単語" }),
		});

	it.each([
		["Web", DEPLOYED_WEB],
		["API と同じオリジン", "http://localhost:8787"],
		["許可した拡張機能", `chrome-extension://${EXTENSION_ID}`],
		["Origin の無いネイティブアプリ", null],
	])("%s からの書き込みは通す", async (_, origin) => {
		expect((await createSet(origin)).status).toBeLessThan(300);
	});

	it.each([
		"https://evil.example.com",
		"http://localhost:3000",
		`chrome-extension://${"p".repeat(32)}`,
		"null",
	])("%s からの書き込みは断る", async (origin) => {
		expect((await createSet(origin)).status).toBe(403);
	});

	it("CORS は許可した相手にだけヘッダーを返す", async () => {
		const preflight = (origin: string) =>
			ctx.request("/api/v1/sets", {
				method: "OPTIONS",
				headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
			});

		const allowed = await preflight(DEPLOYED_WEB);
		const denied = await preflight("http://localhost:3000");

		expect(allowed.headers.get("access-control-allow-origin")).toBe(DEPLOYED_WEB);
		expect(allowed.headers.get("access-control-allow-credentials")).toBe("true");
		expect(denied.headers.get("access-control-allow-origin")).toBeNull();
	});
});

// テスト環境では better-auth の Origin 検査が自動で切れるので、本番と同じく有効にして確かめる
describe("認証 API の Origin 検査", () => {
	let context: ReturnType<typeof createTestContext> & {
		_applyMigrations: () => Promise<void>;
	};
	let handler: (request: Request) => Promise<Response>;

	beforeAll(async () => {
		context = createTestContext() as typeof context;
		await context._applyMigrations();
		const options = createAuthOptions({
			env: {
				ENVIRONMENT: "production",
				BETTER_AUTH_BASE_URL: `${DEPLOYED_WEB}/api/auth`,
				BETTER_AUTH_SECRET: "test-secret-key-for-integration-tests",
			} as Bindings,
			db: context.db as Parameters<typeof createAuthOptions>[0]["db"],
			secondaryStorage: context.storage,
			rateLimit: false,
		});
		handler = betterAuth({
			...options,
			advanced: { ...options.advanced, disableOriginCheck: false },
		}).handler;
	});

	afterAll(() => {
		context.cleanup();
	});

	const signUp = (email: string, headers: Record<string, string>) =>
		handler(
			new Request(`${DEPLOYED_WEB}/api/auth/sign-up/email`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Cookie: "session=anything",
					...headers,
				},
				body: JSON.stringify({ email, password: "password-123456", name: "a" }),
			}),
		);

	it("Web とモバイルアプリは通し、ほかのオリジンは断る", async () => {
		expect((await signUp("web@example.com", { Origin: DEPLOYED_WEB })).status).toBe(200);
		expect((await signUp("app@example.com", { "expo-origin": "hudeato://" })).status).toBe(200);
		expect((await signUp("dev@example.com", { Origin: "http://localhost:3000" })).status).toBe(403);
		expect((await signUp("evil@example.com", { Origin: "https://evil.example.com" })).status).toBe(403);
	});
});
