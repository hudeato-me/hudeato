import { Hono } from "hono";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { createDb } from "./db";
import getAuth from "./lib/auth/auth";
import { forwardRefreshedSessionCookie } from "./lib/auth/forward-refreshed-session-cookie";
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
import billing from "./routes/billing";
import { rateLimiter } from "./utils/rate-limiter";

const app = new Hono<{ Bindings: Bindings; Variables: WordsRouteVariables }>();

// .dev.vars の DEV_ALLOWED_ORIGINS（カンマ区切り）に含まれるオリジンかを判定する。
// 実機（スマホ・別マシン）からの動作確認で使い、値はリポジトリに含めない。
export const isAllowedByEnv = (origin: string, allowList?: string) =>
	(allowList ?? "")
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean)
		.includes(origin);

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
		origin: (origin, c) => {
			if (
				!origin ||
				origin.startsWith("http://localhost:") ||
				origin.startsWith("http://192.168.")
			) {
				return origin;
			}
			// 追加の許可オリジンは .dev.vars（DEV_ALLOWED_ORIGINS, カンマ区切り）で渡す。
			// 実機確認用のホストをコードに直書きしないため。
			if (isAllowedByEnv(origin, c.env.DEV_ALLOWED_ORIGINS)) {
				return origin;
			}
			return "http://localhost:3000";
		},
		allowHeaders: ["Content-Type", "Authorization"],
		allowMethods: ["POST", "GET", "OPTIONS", "PUT", "DELETE", "PATCH"],
		exposeHeaders: ["Content-Length"],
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
	console.error("Global Error Handler:", err);
	return c.text("Internal Server Error", 500);
});

app.on(["POST", "GET"], "/api/auth/*", (c) => {
	try {
		const auth = getAuth(c);
		return auth.handler(c.req.raw);
	} catch (e) {
		console.error("Error in auth handler:", e);
		throw e;
	}
});

app.post("/api/webhooks/polar", handlePolarWebhook);


const api = new Hono<{ Bindings: Bindings; Variables: WordsRouteVariables }>()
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
	.route("/v1/billing", billing)
	.route("/dashboard", dashboard);

// .route() の戻り値をチェーンして型を伝搬させる（Hono RPC に必要）
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const routes = app.route("/api", api);

app.get("/", (c) => {
	return c.text("Hello Hono on Cloudflare Workers!");
});

app.get("/health", (c) => {
	return c.json({ status: "ok" });
});

// fetch(HTTP) と queue(AI補完 consumer) を1つのWorkerでエクスポートする。
// AppType は typeof routes を維持するので RPC 型は壊れない。
// （Hono と workers-types の Request/Response 型差を避けるため satisfies は付けない）
export default {
	fetch: app.fetch,
	queue: handleWordCompletionQueue,
};
export type AppType = typeof routes;
