import { Hono } from "hono";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { routePath } from "hono/route";
import { createDb } from "./db";
import getAuth from "./lib/auth/auth";
import { forwardRefreshedSessionCookie } from "./lib/auth/forward-refreshed-session-cookie";
import { originGuard } from "./lib/auth/origin-guard";
import { isAllowedWebOrigin } from "./lib/auth/origins";
import { logError, redactConsole, requestIdOf } from "./lib/log";
import { RedisParams } from "./lib/redis/redis";
import { handleWordCompletionQueue } from "./modules/ai/completion";
import { handlePolarWebhook } from "./polar";
import { Bindings, WordsRouteVariables } from "./types";
import words from "./routes/words";
import dashboard from "./routes/dashboard";
import presets from "./routes/presets";
import wordSets from "./routes/word-sets";
import upload from "./routes/upload";
import study from "./routes/study";
import quiz from "./routes/quiz";
import cards from "./routes/cards";
import tts from "./routes/tts";
import authConfig from "./routes/auth-config";
import onboarding from "./routes/onboarding";
import billing from "./routes/billing";
import billingPlans from "./routes/billing-plans";
import health from "./routes/health";
import { rateLimiter } from "./utils/rate-limiter";

// ライブラリが直接書くログにも、利用者の値を残さない
redactConsole(console);

const app = new Hono<{ Bindings: Bindings; Variables: WordsRouteVariables }>();

const internalError = (requestId: string) =>
	new Response("Internal Server Error", {
		status: 500,
		headers: {
			"Content-Type": "text/plain; charset=UTF-8",
			"X-Request-Id": requestId,
		},
	});

// ログインしているか検証し、その後の処理で使う DB やユーザー情報をまとめて次に渡す
const protectedMiddleware = createMiddleware<{
	Bindings: Bindings;
	Variables: WordsRouteVariables;
}>(async (c, next) => {
	const auth = getAuth(c);
	const session = forwardRefreshedSessionCookie(
		c,
		await auth.api.getSession({
			headers: c.req.raw.headers,
			returnHeaders: true,
		}),
	);
	if (!session) {
		return c.json({ error: "Unauthorized" }, 401);
	}

	const db = createDb(c.env.TURSO_DATABASE_URL, c.env.TURSO_AUTH_TOKEN);
	const redisParams: RedisParams = {
		upstashRedisRestUrl: c.env.UPSTASH_REDIS_REST_URL,
		upstashRedisRestToken: c.env.UPSTASH_REDIS_REST_TOKEN,
	};

	c.set("userId", session.user.id);
	c.set("db", db);
	c.set("redisParams", redisParams);

	await next();
});

app.use(
	"*",
	cors({
		// 公開環境では設定したオリジンだけ。許可しない相手にはヘッダーを返さない。
		origin: (origin, c) => (isAllowedWebOrigin(origin, c.env) ? origin : null),
		allowHeaders: ["Content-Type", "Authorization"],
		allowMethods: ["POST", "GET", "OPTIONS", "PUT", "DELETE", "PATCH"],
		exposeHeaders: ["Content-Length", "Retry-After", "X-Request-Id"],
		maxAge: 600,
		credentials: true,
	}),
);

app.onError((err, c) => {
	// 上限超過（402）など、状態コードを決めて投げたものはそのまま返す
	if (err instanceof HTTPException) {
		const res = err.getResponse();
		return c.newResponse(res.body, res);
	}
	const requestId = requestIdOf(c.req.raw);
	// URL には ID や入力した言葉が含まれうるので、登録したルートの形で残す
	logError("request.failed", err, {
		requestId,
		method: c.req.method,
		route: routePath(c),
	});
	c.header("X-Request-Id", requestId);
	return c.text("Internal Server Error", 500);
});

app.on(["POST", "GET"], "/api/auth/*", async (c) => {
	const auth = getAuth(c);
	// 受け取ったままのリクエストはヘッダーを書き換えられず、モバイル向けの
	// expo プラグインが Origin を足すところで失敗するので、作り直して渡す。
	const response = await auth.handler(new Request(c.req.raw));
	// better-auth が応答にしてしまう 500 は、ここでしか気づけない
	if (response.status >= 500) {
		logError("auth.error_response", undefined, {
			requestId: requestIdOf(c.req.raw),
			status: response.status,
		});
	}
	return response;
});

app.post("/api/webhooks/polar", handlePolarWebhook);

const api = new Hono<{ Bindings: Bindings; Variables: WordsRouteVariables }>()
	// 他のサイトからの書き込みは、セッションを調べる前に断る
	.use("*", originGuard)
	.use("*", protectedMiddleware)
	.use("*", rateLimiter)
	.route("/v1/presets", presets)
	.route("/v1/sets", wordSets)
	.route("/v1/sets/:setId/words", words)
	.route("/v1/study", study)
	.route("/v1/quiz", quiz)
	.route("/v1/cards", cards)
	.route("/v1/tts", tts)
	.route("/v1/upload", upload)
	.route("/v1/onboarding", onboarding)
	.route("/v1/billing", billing)
	.route("/dashboard", dashboard);

// .route() の戻り値をチェーンして型を伝搬させる（Hono RPC に必要）
// ログインなしで読める API は、認証のかかる api より先に置く
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const routes = app
	.route("/api/auth-config", authConfig)
	.route("/api/v1/billing/plans", billingPlans)
	.route("/api", api);

app.get("/", (c) => {
	return c.text("Hello Hono on Cloudflare Workers!");
});

app.route("/health", health);

// fetch(HTTP) と queue(AI補完 consumer) を1つのWorkerでエクスポートする。
// AppType は typeof routes を維持するので RPC 型は壊れない。
// （Hono と workers-types の Request/Response 型差を避けるため satisfies は付けない）
export default {
	fetch: async (...args: Parameters<typeof app.fetch>) => {
		try {
			return await app.fetch(...args);
		} catch (error) {
			// Error でない値が投げられると onError を素通りし、実行環境が値ごとログに出す
			const requestId = requestIdOf(args[0] as Request);
			logError("request.failed", error, { requestId });
			return internalError(requestId);
		}
	},
	queue: handleWordCompletionQueue,
};
export type AppType = typeof routes;
