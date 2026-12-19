import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { openAPI } from "better-auth/plugins";
import { createDb } from "../../db";
import { upstashSecondaryStorage } from "../redis/auth-storage";

export interface BetterAuthConfigType {
	tursoDatabaseUrl: string;
	tursoAuthToken: string;

	betterAuthBaseUrl: string;
	// セッションの署名鍵。未指定なら better-auth が環境変数 BETTER_AUTH_SECRET を読む（ローカル開発）。
	betterAuthSecret?: string;

	upstashRedisRestUrl: string;
	upstashRedisRestToken: string;

	// 追加で信頼するオリジン（カンマ区切り）。実機確認用に .dev.vars で渡す。
	devAllowedOrigins?: string;
}

export const betterAuthConfig = (
	{
		tursoDatabaseUrl,
		tursoAuthToken,
		betterAuthBaseUrl,
		betterAuthSecret,
		upstashRedisRestUrl,
		upstashRedisRestToken,
		devAllowedOrigins,
	}: BetterAuthConfigType
) => {
	const db = createDb(tursoDatabaseUrl, tursoAuthToken);
	return betterAuth({
		database: drizzleAdapter(db, {
			provider: "sqlite",
		}),
		secondaryStorage: upstashSecondaryStorage({
			upstashRedisRestUrl,
			upstashRedisRestToken,
		}),
		emailAndPassword: {
			enabled: true,
		},
		plugins: [openAPI()],
		baseURL: betterAuthBaseUrl,
		secret: betterAuthSecret,
		trustedOrigins: (request) => {
			const origin = request?.headers.get("origin")
			if (!origin) return []
			// localhost / 127.0.0.1 / RFC1918 private IPs を任意ポートで許可（開発用）
			const devOriginPattern = /^http:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}):\d+$/
			if (devOriginPattern.test(origin)) return [origin]
			// それ以外は .dev.vars の DEV_ALLOWED_ORIGINS（カンマ区切り）で明示的に許可する。
			// 実機確認用のホストをコードに直書きしないため。
			const allowed = (devAllowedOrigins ?? "")
				.split(",")
				.map((entry) => entry.trim())
				.filter(Boolean)
			if (allowed.includes(origin)) return [origin]
			return []
		},
	})
}
