import { Context } from "hono";
import { createDb } from "../../db";
import type { Bindings } from "../../types/bindings";
import { upstashSecondaryStorage } from "../redis/auth-storage";
import { createAuth } from "./better-auth-config";

const getAuth = (c: Context) => {
	const env = c.env as Bindings;
	return createAuth({
		env,
		db: createDb(env.TURSO_DATABASE_URL, env.TURSO_AUTH_TOKEN),
		secondaryStorage: upstashSecondaryStorage({
			upstashRedisRestUrl: env.UPSTASH_REDIS_REST_URL,
			upstashRedisRestToken: env.UPSTASH_REDIS_REST_TOKEN,
		}),
		waitUntil: (task) => c.executionCtx.waitUntil(task),
	});
};

export default getAuth;
