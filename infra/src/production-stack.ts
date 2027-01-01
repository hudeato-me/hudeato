import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Turso from "@alchemy.run/turso";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import { apiCompatibility, repoRoot } from "./constants.ts";
import { prepareApiMigrations } from "./migrations.ts";
import { readProductionConfig } from "./production-config.ts";

// 本番環境（stage は production だけ）。
//
// - 資源の名前は固定する。別のスタックや stage と混ざらず、状態を失っても同じものを指し直せる。
//   同じ名前の資源がすでにあるとデプロイは失敗する（勝手に乗っ取らない）。
// - データを持つ資源は protect にする。作り直しや削除を含む変更は、適用の前に失敗する。
// - cron は無い（API に定期実行の処理が無いため）。

const PRODUCTION_STAGE = "production";

const productionName = (resource: string) => `hudeato-production-${resource}`;

// 失敗した言葉を調べられるよう、デッドレターは Queues の上限まで残す
const DEAD_LETTER_RETENTION_SECONDS = 14 * 24 * 60 * 60;

// 呼び出しログには URL が載り、検索や照合の URL には利用者が打った言葉が入るので残さない。
// 件数やエラー率は Workers のメトリクスで見る。
const observability = {
	enabled: true,
	logs: { enabled: true, invocationLogs: false },
};

export const productionStack = Effect.gen(function* () {
	const stage = yield* Alchemy.Stage;
	if (stage !== PRODUCTION_STAGE) {
		throw new Error(`本番の stage は ${PRODUCTION_STAGE} を指定してください（指定値: ${stage}）`);
	}
	const config = yield* readProductionConfig;
	const webOrigin = `https://${config.webHostname}`;

	// --- データ ---------------------------------------------------------------
	const databaseGroup = yield* Turso.Group("DatabaseGroup", {
		name: productionName("db"),
		location: config.tursoLocation,
		deleteProtection: true,
	}).pipe(Alchemy.RemovalPolicy.protect());
	// ここでマイグレーションが適用される。API はこの後に更新される（database の出力を使うため）
	const database = yield* Turso.Database("Database", {
		name: productionName("db"),
		group: databaseGroup.name,
		migrations: prepareApiMigrations(),
		deleteProtection: true,
	}).pipe(Alchemy.RemovalPolicy.protect());
	const databaseToken = yield* Turso.DatabaseToken("DatabaseToken", { database: database.name });

	const imagesBucket = yield* Cloudflare.R2.Bucket("Images", {
		name: productionName("images"),
	}).pipe(Alchemy.RemovalPolicy.protect());
	const meaningCache = yield* Cloudflare.KV.Namespace("MeaningCache", {
		title: productionName("meaning-cache"),
	}).pipe(Alchemy.RemovalPolicy.protect());
	const wordCompletionQueue = yield* Cloudflare.Queues.Queue("WordCompletionQueue", {
		name: productionName("word-completion"),
	}).pipe(Alchemy.RemovalPolicy.protect());
	const deadLetterQueue = yield* Cloudflare.Queues.Queue("WordCompletionDeadLetterQueue", {
		name: productionName("word-completion-dlq"),
		messageRetentionPeriod: DEAD_LETTER_RETENTION_SECONDS,
	}).pipe(Alchemy.RemovalPolicy.protect());

	// 差出人を決めるまではメール送信を付けない（パスワード再設定は画面にも出ない）
	const email = config.emailFrom
		? yield* Cloudflare.Email.SendEmail("EMAIL", { allowedSenderAddresses: [config.emailFrom] })
		: undefined;

	// --- API ------------------------------------------------------------------
	// 公開 URL は持たせない。Web からの Service Binding でだけ呼ばれる。
	const api = yield* Cloudflare.Worker("Api", {
		name: productionName("api"),
		main: path.join(repoRoot, "apps/api/src/index.ts"),
		workersDev: false,
		compatibility: apiCompatibility,
		observability,
		env: {
			ENVIRONMENT: "production",
			TURSO_DATABASE_URL: database.url,
			TURSO_AUTH_TOKEN: databaseToken.token,
			BETTER_AUTH_BASE_URL: `${webOrigin}/api/auth`,
			BETTER_AUTH_SECRET: config.authSecret,
			WEB_ORIGIN: webOrigin,
			UPSTASH_REDIS_REST_URL: config.upstashUrl,
			UPSTASH_REDIS_REST_TOKEN: config.upstashToken,
			GOOGLE_CLIENT_ID: config.googleClientId,
			GOOGLE_CLIENT_SECRET: config.googleClientSecret,
			GOOGLE_TTS_API_KEY: config.googleTtsApiKey,
			ANTHROPIC_API_KEY: config.anthropicApiKey,
			ANTHROPIC_COMPLETION_MODEL: config.anthropicModel,
			POLAR_SERVER: "production",
			POLAR_ACCESS_TOKEN: config.polarAccessToken,
			POLAR_WEBHOOK_SECRET: config.polarWebhookSecret,
			POLAR_PRO_PRODUCT_ID: config.polarProProductId,
			EXTENSION_IDS: config.extensionIds,
			HEALTH_CHECK_TOKEN: config.healthCheckToken,
			IMAGES_BUCKET: imagesBucket,
			MEANING_CACHE: meaningCache,
			WORD_COMPLETION_QUEUE: wordCompletionQueue,
			AI: Cloudflare.Workers.AI(),
			...(email && { EMAIL: email, EMAIL_FROM: config.emailFrom }),
		},
	});

	// 再試行の回数などは apps/api/wrangler.toml の [[queues.consumers]] と揃える。
	// 失敗の記録もできなかった言葉だけが、デッドレターに移る。
	yield* Cloudflare.Queues.Consumer("WordCompletionConsumer", {
		queueId: wordCompletionQueue.queueId,
		scriptName: api.workerName,
		deadLetterQueue: deadLetterQueue.queueName,
		settings: { batchSize: 10, maxRetries: 3, maxWaitTimeMs: 5000 },
	});

	// --- Web ------------------------------------------------------------------
	const web = yield* Cloudflare.Website.Vite("Web", {
		name: productionName("web"),
		rootDir: path.join(repoRoot, "apps/web"),
		domain: config.webHostname,
		workersDev: false,
		observability,
		env: {
			// /api/* と /health を API Worker に渡す（apps/web/src/server.ts）
			API: api,
			// 以下はビルド時に埋め込まれる
			VITE_API_URL: webOrigin,
			VITE_SITE_URL: webOrigin,
			...config.publicWebEnv,
		},
		memo: {
			include: ["**/*", "../api/src/**", "../../packages/*/src/**"],
			lockfile: true,
		},
	});

	return { webUrl: web.url, apiWorker: api.workerName };
});
