import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as GitHub from "@alchemy.run/github";
import * as Turso from "@alchemy.run/turso";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import {
	githubIdentityProviderName,
	githubOwner,
	githubRepository,
	parsePreviewStage,
	previewHostname,
	previewTursoGroup,
	repoRoot,
} from "./src/constants.ts";
import { prepareApiMigrations } from "./src/migrations.ts";

// Workers の互換日付とフラグ。日付はローカル開発の apps/api/wrangler.toml と揃える。
// Alchemy のバンドラ（新しい unenv）はネイティブの `process` を前提にするため、
// この古い日付では nodejs_compat_v2 を明示しないと起動時に落ちる（wrangler の古い unenv は不要）。
const apiCompatibility = { date: "2024-04-01", flags: ["nodejs_compat", "nodejs_compat_v2"] };

// 任意の secret。未設定なら空文字を渡す（API 側は空なら機能を無効にする）。
const optionalSecret = (name: string) =>
	Config.Redacted(name).pipe(Config.withDefault(Redacted.make("")));

// PR ごとのプレビュー環境。stage は `pr-<PR番号>`。
// PR が閉じたら（マージ含む）`alchemy destroy --stage pr-<PR番号>` でここにあるものを全部消す。
export default Alchemy.Stack(
	"hudeato-preview",
	{
		providers: Layer.mergeAll(Cloudflare.providers(), Turso.providers(), GitHub.providers()),
		state: Cloudflare.state(),
	},
	Effect.gen(function* () {
		const stage = yield* Alchemy.Stage;
		const pullRequestNumber = parsePreviewStage(stage);
		const webHostname = previewHostname(stage);
		const webOrigin = `https://${webHostname}`;

		// --- データ ---------------------------------------------------------
		// 本番のデータは使わない。空の DB を作り、apps/api のマイグレーションだけを流す。
		const database = yield* Turso.Database("Database", {
			group: previewTursoGroup,
			migrations: prepareApiMigrations(),
		});
		const databaseToken = yield* Turso.DatabaseToken("DatabaseToken", {
			database: database.name,
		});

		const imagesBucket = yield* Cloudflare.R2.Bucket("Images", { forceDestroy: true });
		const meaningCache = yield* Cloudflare.KV.Namespace("MeaningCache");
		// コンシューマはキュー1つにつき1つしか付けられないので、キューも PR ごとに分ける。
		const wordCompletionQueue = yield* Cloudflare.Queues.Queue("WordCompletionQueue");

		// --- API ------------------------------------------------------------
		// 公開 URL は持たせない（workers.dev も無効）。Web からの Service Binding でだけ呼ばれる。
		const api = yield* Cloudflare.Worker("Api", {
			main: path.join(repoRoot, "apps/api/src/index.ts"),
			workersDev: false,
			compatibility: apiCompatibility,
			env: {
				ENVIRONMENT: "preview",
				TURSO_DATABASE_URL: database.url,
				TURSO_AUTH_TOKEN: databaseToken.token,
				// ブラウザからは Web と同じオリジンの /api/auth に見える
				BETTER_AUTH_BASE_URL: `${webOrigin}/api/auth`,
				BETTER_AUTH_SECRET: yield* Alchemy.makeRandom("BetterAuthSecret"),
				DEV_ALLOWED_ORIGINS: webOrigin,
				UPSTASH_REDIS_REST_URL: yield* Config.String("PREVIEW_UPSTASH_REDIS_REST_URL"),
				UPSTASH_REDIS_REST_TOKEN: yield* Config.Redacted("PREVIEW_UPSTASH_REDIS_REST_TOKEN"),
				// 未設定なら空文字で渡し、発音(TTS)・決済はプレビューでは無効のまま動かす
				GOOGLE_TTS_API_KEY: yield* optionalSecret("PREVIEW_GOOGLE_TTS_API_KEY"),
				// 鍵があれば意味の生成に Claude API を使い、未設定なら Workers AI を使う
				ANTHROPIC_API_KEY: yield* optionalSecret("PREVIEW_ANTHROPIC_API_KEY"),
				ANTHROPIC_COMPLETION_MODEL: yield* Config.String("PREVIEW_ANTHROPIC_COMPLETION_MODEL").pipe(
					Config.withDefault(""),
				),
				// プレビューは Polar のテスト環境にだけつなぐ
				POLAR_SERVER: "sandbox",
				POLAR_ACCESS_TOKEN: yield* optionalSecret("PREVIEW_POLAR_ACCESS_TOKEN"),
				POLAR_WEBHOOK_SECRET: yield* optionalSecret("PREVIEW_POLAR_WEBHOOK_SECRET"),
				POLAR_PRO_PRODUCT_ID: yield* optionalSecret("PREVIEW_POLAR_PRO_PRODUCT_ID"),
				WEB_ORIGIN: webOrigin,
				IMAGES_BUCKET: imagesBucket,
				MEANING_CACHE: meaningCache,
				WORD_COMPLETION_QUEUE: wordCompletionQueue,
				AI: Cloudflare.Workers.AI(),
			},
		});

		// apps/api/wrangler.toml の [[queues.consumers]] と同じ設定
		yield* Cloudflare.Queues.Consumer("WordCompletionConsumer", {
			queueId: wordCompletionQueue.queueId,
			scriptName: api.workerName,
			settings: { batchSize: 10, maxRetries: 3, maxWaitTimeMs: 5000 },
		});

		// --- Web ------------------------------------------------------------
		const githubIdentityProvider = Cloudflare.Access.IdentityProvider.lookup({
			name: githubIdentityProviderName,
		});
		const allowedEmails = (yield* Config.String("PREVIEW_ALLOWED_EMAILS"))
			.split(",")
			.map((email) => email.trim())
			.filter(Boolean);

		const web = yield* Cloudflare.Website.Vite("Web", {
			rootDir: path.join(repoRoot, "apps/web"),
			domain: webHostname,
			workersDev: false,
			env: {
				// /api/* を API Worker に渡す（apps/web/src/server.ts）
				API: api,
				// ブラウザからの API 呼び出しを同じオリジンに向ける（ビルド時に埋め込まれる）
				VITE_API_URL: webOrigin,
			},
			// GitHub でログインした、許可したアカウントだけが開ける
			access: {
				name: `hudeato preview ${stage}`,
				allowedIdps: [githubIdentityProvider.identityProviderId],
				autoRedirectToIdentity: true,
				sessionDuration: "24h",
				policies: [
					{
						name: "allowed-github-accounts",
						decision: "allow",
						include: allowedEmails.map((email) => ({ email })),
					},
				],
			},
			// apps/web が型やコードを参照している兄弟パッケージの変更でも作り直す
			memo: {
				include: ["**/*", "../api/src/**", "../../packages/*/src/**"],
				lockfile: true,
			},
		});

		// --- PR コメント ----------------------------------------------------
		// 同じコメントを push のたびに書き換え、PR が閉じたら消す。
		// GITHUB_SHA は pull_request イベントだと PR のマージコミットになるので、head の SHA を CI から渡す。
		const commitSha = process.env.PREVIEW_COMMIT_SHA?.slice(0, 7) ?? "local";
		yield* GitHub.Comment("PreviewComment", {
			owner: githubOwner,
			repository: githubRepository,
			issueNumber: pullRequestNumber,
			allowDelete: true,
			body: `
				### プレビュー環境

				| | |
				|---|---|
				| URL | ${webOrigin} |
				| コミット | \`${commitSha}\` |

				- GitHub アカウントでログインすると開けます（許可したアカウントのみ）。
				- DB は空の状態から始まります。アプリ内で新規登録して確認してください。
				- この PR を閉じる（マージ含む）と、環境ごと削除されます。
			`,
		});

		return {
			webUrl: web.url,
			apiWorker: api.workerName,
		};
	}),
);
