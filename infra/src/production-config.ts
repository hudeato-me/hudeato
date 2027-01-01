import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { optionalSecret, optionalString } from "./config.ts";

// 本番デプロイが読む環境変数。値はリポジトリに置かない（一覧と入手場所は docs/deploy.md）。

// 公開ページに出る値。Web のビルドに埋め込まれるので秘密を入れない。
const publicWebVariables = [
	"VITE_OPERATOR_NAME",
	"VITE_OPERATOR_REPRESENTATIVE",
	"VITE_OPERATOR_ADDRESS",
	"VITE_OPERATOR_PHONE",
	"VITE_OPERATOR_EMAIL",
	"VITE_OPERATOR_EFFECTIVE_DATE",
	"VITE_OPERATOR_REFUND_POLICY",
	"VITE_EXTENSION_STORE_URL",
	"VITE_APP_STORE_URL",
	"VITE_PLAY_STORE_URL",
] as const;

const hostnamePattern = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
const MIN_AUTH_SECRET_LENGTH = 32;

// 組の一部だけが入っていると、気づかないまま機能が無効で公開されるので止める
const assertAllOrNone = (values: Record<string, Redacted.Redacted<string> | string>) => {
	const isSet = (value: Redacted.Redacted<string> | string) =>
		(typeof value === "string" ? value : Redacted.value(value)) !== "";
	const missing = Object.keys(values).filter((name) => !isSet(values[name]));
	if (missing.length > 0 && missing.length < Object.keys(values).length) {
		throw new Error(
			`${Object.keys(values).join(" / ")} はまとめて設定してください（未設定: ${missing.join(", ")}）`,
		);
	}
};

export const readProductionConfig = Effect.gen(function* () {
	// ドメインは人が決めるので、既定値を持たない
	const webHostname = yield* Config.String("PRODUCTION_WEB_HOSTNAME");
	if (!hostnamePattern.test(webHostname)) {
		throw new Error(
			`PRODUCTION_WEB_HOSTNAME はホスト名だけを指定してください（例: example.com。指定値: ${webHostname}）`,
		);
	}
	const authSecret = yield* Config.Redacted("PRODUCTION_BETTER_AUTH_SECRET");
	if (Redacted.value(authSecret).length < MIN_AUTH_SECRET_LENGTH) {
		throw new Error(`PRODUCTION_BETTER_AUTH_SECRET は ${MIN_AUTH_SECRET_LENGTH} 文字以上にしてください`);
	}

	const google = {
		PRODUCTION_GOOGLE_CLIENT_ID: yield* optionalSecret("PRODUCTION_GOOGLE_CLIENT_ID"),
		PRODUCTION_GOOGLE_CLIENT_SECRET: yield* optionalSecret("PRODUCTION_GOOGLE_CLIENT_SECRET"),
	};
	const polar = {
		PRODUCTION_POLAR_ACCESS_TOKEN: yield* optionalSecret("PRODUCTION_POLAR_ACCESS_TOKEN"),
		PRODUCTION_POLAR_WEBHOOK_SECRET: yield* optionalSecret("PRODUCTION_POLAR_WEBHOOK_SECRET"),
		PRODUCTION_POLAR_PRO_PRODUCT_ID: yield* optionalSecret("PRODUCTION_POLAR_PRO_PRODUCT_ID"),
	};
	assertAllOrNone(google);
	assertAllOrNone(polar);

	const publicWebEnv: Record<string, string> = {};
	for (const name of publicWebVariables) publicWebEnv[name] = yield* optionalString(name);

	return {
		webHostname,
		authSecret,
		tursoLocation: yield* Config.String("PRODUCTION_TURSO_LOCATION").pipe(
			Config.withDefault("aws-ap-northeast-1"),
		),
		upstashUrl: yield* Config.String("PRODUCTION_UPSTASH_REDIS_REST_URL"),
		upstashToken: yield* Config.Redacted("PRODUCTION_UPSTASH_REDIS_REST_TOKEN"),
		googleClientId: google.PRODUCTION_GOOGLE_CLIENT_ID,
		googleClientSecret: google.PRODUCTION_GOOGLE_CLIENT_SECRET,
		emailFrom: yield* optionalString("PRODUCTION_EMAIL_FROM"),
		googleTtsApiKey: yield* optionalSecret("PRODUCTION_GOOGLE_TTS_API_KEY"),
		anthropicApiKey: yield* optionalSecret("PRODUCTION_ANTHROPIC_API_KEY"),
		anthropicModel: yield* optionalString("PRODUCTION_ANTHROPIC_COMPLETION_MODEL"),
		polarAccessToken: polar.PRODUCTION_POLAR_ACCESS_TOKEN,
		polarWebhookSecret: polar.PRODUCTION_POLAR_WEBHOOK_SECRET,
		polarProProductId: polar.PRODUCTION_POLAR_PRO_PRODUCT_ID,
		extensionIds: yield* optionalString("PRODUCTION_EXTENSION_IDS"),
		healthCheckToken: yield* optionalSecret("PRODUCTION_HEALTH_CHECK_TOKEN"),
		publicWebEnv,
	};
});
