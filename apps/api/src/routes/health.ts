import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { createDb } from "../db";
import { logError } from "../lib/log";
import { getRedis } from "../lib/redis/redis";
import type { Bindings } from "../types";

// 生存確認。マウント: /health
// 誰にでも返すのは「Worker が応答している」ことだけ。
// DB と Redis まで確かめる /health/ready は、合い言葉を知る監視だけが読める。

const CHECK_TIMEOUT_MS = 3_000;

// 中身は返さず、動いているかだけを見る。失敗の種類はログに残す
const check = async (name: "database" | "redis", probe: () => Promise<unknown>) => {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		await Promise.race([
			probe(),
			new Promise((_, reject) => {
				timer = setTimeout(() => reject(new Error("timeout")), CHECK_TIMEOUT_MS);
			}),
		]);
		return "ok" as const;
	} catch (error) {
		logError("health.check_failed", error, { check: name });
		return "error" as const;
	} finally {
		clearTimeout(timer);
	}
};

// 合い言葉の比較は、かかる時間から中身が分からないように行う
const isSameSecret = async (given: string, expected: string) => {
	const digest = async (value: string) =>
		new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
	const [left, right] = await Promise.all([digest(given), digest(expected)]);
	return left.reduce((diff, byte, index) => diff | (byte ^ right[index]), 0) === 0;
};

const health = new Hono<{ Bindings: Bindings }>()
	.get("/", (c) => c.json({ status: "ok" }))
	.get("/ready", async (c) => {
		const expected = c.env.HEALTH_CHECK_TOKEN;
		const given = c.req.header("authorization") ?? "";
		// 合い言葉が無い・違うときは、経路が無いのと同じ応答にする
		if (!expected || !(await isSameSecret(given, `Bearer ${expected}`))) {
			return c.notFound();
		}

		const [database, redis] = await Promise.all([
			check("database", () =>
				createDb(c.env.TURSO_DATABASE_URL, c.env.TURSO_AUTH_TOKEN).run(sql`select 1`),
			),
			check("redis", () =>
				getRedis({
					upstashRedisRestUrl: c.env.UPSTASH_REDIS_REST_URL,
					upstashRedisRestToken: c.env.UPSTASH_REDIS_REST_TOKEN,
				}).ping(),
			),
		]);
		const isHealthy = database === "ok" && redis === "ok";
		c.header("Cache-Control", "no-store");
		return c.json(
			{ status: isHealthy ? "ok" : "degraded", checks: { database, redis } },
			isHealthy ? 200 : 503,
		);
	});

export default health;
