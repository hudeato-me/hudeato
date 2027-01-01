import { createDb } from "../db";
import { createAuth } from "../lib/auth/better-auth-config";
import { upstashSecondaryStorage } from "../lib/redis/auth-storage";
import type { Bindings } from "../types";

// better-auth の CLI に本番と同じ設定を読ませるための入口
const getAuth = () => {
	const env = process.env as unknown as Bindings;
	return createAuth({
		env,
		db: createDb(env.TURSO_DATABASE_URL, env.TURSO_AUTH_TOKEN),
		secondaryStorage: upstashSecondaryStorage({
			upstashRedisRestUrl: env.UPSTASH_REDIS_REST_URL,
			upstashRedisRestToken: env.UPSTASH_REDIS_REST_TOKEN,
		}),
	});
};

export default getAuth;
