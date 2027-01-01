import { serve } from "@hono/node-server";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { mkdir } from "node:fs/promises";
import * as path from "node:path";
import worker from "../index";
import { enableDetailedErrorLogs } from "../lib/log";
import type { WordCompletionMessage } from "../modules/ai/completion";
import type { Bindings } from "../types";
import { createFakeAi } from "./fake-ai";
import { createConsoleEmail } from "./fake-email";
import { FAKE_POLAR_ENV, installFakePolar } from "./fake-polar";
import { createMemoryKv } from "./fake-kv";
import { createLocalQueue } from "./fake-queue";
import { createDiskR2 } from "./fake-r2";
import { startFakeRedisServer } from "./fake-redis";
import { readLocalConfig } from "./local-config";

// ===========================================================================
// 外部サービスなしで API を動かすローカル開発サーバー（pnpm --filter api dev:local）。
// 本番と同じ Worker（src/index.ts）を Node で動かし、Bindings だけを偽物にする。
// ===========================================================================

const MIGRATIONS_DIR = path.resolve(__dirname, "../../migrations");

// 未適用のマイグレーションだけを当てる。
const migrateDatabase = async (url: string) => {
	const client = createClient({ url });
	// 書き込み中でも読めるようにする（設定は DB ファイルに残る）
	await client.execute("PRAGMA journal_mode = WAL");
	await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_DIR });
	client.close();
};

// Workers の ExecutionContext。Node はプロセスが生きているので、失敗を記録するだけでよい。
const executionContext = {
	waitUntil: (promise: Promise<unknown>) => {
		promise.catch((error) => console.error("waitUntil failed", error));
	},
	passThroughOnException: () => {},
	props: {},
};

const main = async () => {
	// 手元のデータは作り物なので、原因を追えるようにメッセージも出す
	enableDetailedErrorLogs();
	const { port, dataDir, databaseUrl, webOrigin } = readLocalConfig();
	await mkdir(dataDir, { recursive: true });
	await migrateDatabase(databaseUrl);
	const redis = await startFakeRedisServer();
	const localBilling = process.env.LOCAL_BILLING === "1";
	if (localBilling) installFakePolar();

	const env: Bindings = {
		ENVIRONMENT: "development",
		TURSO_DATABASE_URL: databaseUrl,
		TURSO_AUTH_TOKEN: "",
		BETTER_AUTH_BASE_URL: `http://localhost:${port}`,
		// 手元だけで使う固定値。再起動してもセッションの署名が変わらないようにする
		BETTER_AUTH_SECRET: "hudeato-local-development-only-secret",
		UPSTASH_REDIS_REST_URL: redis.url,
		UPSTASH_REDIS_REST_TOKEN: redis.token,
		// 空なら課金は無効になり、上限もかからない
		POLAR_ACCESS_TOKEN: "",
		...(localBilling ? FAKE_POLAR_ENV : {}),
		IMAGES_BUCKET: createDiskR2(path.join(dataDir, "r2")),
		AI: createFakeAi({
			delayMs: process.env.FAKE_AI_DELAY_MS
				? Number(process.env.FAKE_AI_DELAY_MS)
				: undefined,
		}),
		MEANING_CACHE: createMemoryKv(),
		WORD_COMPLETION_QUEUE: createLocalQueue<WordCompletionMessage>({
			consume: (batch) => worker.queue(batch, env),
		}),
		WEB_ORIGIN: webOrigin,
		DEV_ALLOWED_ORIGINS: webOrigin,
		EMAIL: createConsoleEmail(),
		EMAIL_FROM: "noreply@localhost.test",
		// 手元の OAuth クライアントで Google ログインを試すときだけ渡す
		GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
		GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
	};

	serve(
		{
			fetch: (request) => worker.fetch(request, env, executionContext),
			port,
		},
		() => {
			console.log(`API (local): http://localhost:${port}`);
			console.log(`データ: ${dataDir}`);
		},
	);
};

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
