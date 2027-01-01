import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createStudyTestApp, requestWithSession, signUpAndGetSession } from "./helpers";
import { waitForSessionCacheToExpire } from "./session-cache";
import { createTestContext, type TestContext } from "./setup";

// ===========================================================================
// セッション延長の結合テスト
// API ルートへのアクセスでセッションが延長されたとき、ブラウザの Cookie も
// 延長されること（サーバ側だけ延長されて Cookie が先に切れないこと）を確かめる。
// ===========================================================================

const ONE_DAY_IN_MS = 24 * 60 * 60 * 1000;
const SESSION_COOKIE_NAME = "better-auth.session_token";

let ctx: TestContext & { _applyMigrations: () => Promise<void> };
let app: ReturnType<typeof createStudyTestApp>;
let cookie: string;

beforeAll(async () => {
	ctx = createTestContext() as TestContext & {
		_applyMigrations: () => Promise<void>;
	};
	await ctx._applyMigrations();
	app = createStudyTestApp(ctx);
	({ cookie } = await signUpAndGetSession(app));
});

afterAll(() => {
	ctx.cleanup();
});

afterEach(() => {
	vi.useRealTimers();
});

/** ストア上のセッションの期限を書き換え、延長が必要な古さにする */
async function ageStoredSession(expiresInFromNowMs: number) {
	const sessionToken = decodeURIComponent(
		cookie.split(`${SESSION_COOKIE_NAME}=`)[1].split(";")[0],
	).split(".")[0];
	const stored = await ctx.storage.get(sessionToken);
	if (!stored) throw new Error("ストアにセッションが見つからない");
	const parsed = JSON.parse(stored);
	parsed.session.expiresAt = new Date(Date.now() + expiresInFromNowMs).toISOString();
	parsed.session.updatedAt = new Date(Date.now() - 2 * ONE_DAY_IN_MS).toISOString();
	await ctx.storage.set(sessionToken, JSON.stringify(parsed), 60 * 60);
}

function sessionCookieMaxAge(res: Response): number | null {
	const sessionCookie = res.headers
		.getSetCookie()
		.find((header) => header.startsWith(`${SESSION_COOKIE_NAME}=`));
	const maxAge = sessionCookie?.match(/Max-Age=(\d+)/i)?.[1];
	return maxAge ? Number(maxAge) : null;
}

describe("API ルートでのセッション延長", () => {
	it("延長が必要なセッションで API を叩くと、延長後の Cookie が返る", async () => {
		// 延長は保管先を見に行くときに起きる。Cookie の写しが有効な間は見に行かない
		waitForSessionCacheToExpire();
		await ageStoredSession(2 * ONE_DAY_IN_MS);

		const res = await requestWithSession(app, "/api/v1/study/any-set/targets", cookie);

		expect(res.status).not.toBe(401);
		const maxAge = sessionCookieMaxAge(res);
		expect(maxAge).not.toBeNull();
		// 残り2日だった期限が、セッション期限いっぱいまで延びている
		expect(maxAge).toBeGreaterThan(2 * 24 * 60 * 60);
	});

	it("延長が不要なセッションでは Cookie を出し直さない", async () => {
		const res = await requestWithSession(app, "/api/v1/study/any-set/targets", cookie);

		expect(res.status).not.toBe(401);
		expect(sessionCookieMaxAge(res)).toBeNull();
	});
});
