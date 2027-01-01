import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as authSchema from "../db/auth-schema";
import * as billingSchema from "../db/billing-schema";
import * as wordSchema from "../db/word-schema";
import { createDiskR2 } from "../dev/fake-r2";
import { createAuth, type Auth } from "../lib/auth/better-auth-config";
import type { Bindings } from "../types";

// auth + billing + word(学習系含む) の全スキーマをマージし、テストでも全テーブルの
// relational query API を使えるようにする。
const schema = { ...authSchema, ...billingSchema, ...wordSchema };

// ---------------------------------------------------------------------------
// In-memory Redis mock for secondaryStorage
// ---------------------------------------------------------------------------
const createInMemoryStorage = () => {
	const store = new Map<string, { value: string; expiresAt?: number }>();

	return {
		get: async (key: string) => {
			const entry = store.get(key);
			if (!entry) return null;
			if (entry.expiresAt && Date.now() > entry.expiresAt) {
				store.delete(key);
				return null;
			}
			return entry.value;
		},
		set: async (key: string, value: string, ttl?: number) => {
			store.set(key, {
				value,
				expiresAt: ttl ? Date.now() + ttl * 1000 : undefined,
			});
		},
		delete: async (key: string) => {
			store.delete(key);
		},
		/** テストヘルパー: ストアを全消去 */
		_clear: () => store.clear(),
		/** テストヘルパー: 全エントリを返す（期限切れ除外） */
		_entries: () => {
			const result: Record<string, string> = {};
			for (const [key, entry] of store) {
				if (!entry.expiresAt || Date.now() <= entry.expiresAt) {
					result[key] = entry.value;
				}
			}
			return result;
		},
		/** テストヘルパー: 指定キーが存在するか確認 */
		_has: (key: string) => {
			const entry = store.get(key);
			if (!entry) return false;
			if (entry.expiresAt && Date.now() > entry.expiresAt) return false;
			return true;
		},
		/** テストヘルパー: プレフィックスに一致するキーを返す */
		_keys: (prefix?: string) => {
			const keys: string[] = [];
			for (const [key, entry] of store) {
				if (entry.expiresAt && Date.now() > entry.expiresAt) continue;
				if (!prefix || key.startsWith(prefix)) keys.push(key);
			}
			return keys;
		},
	};
};

export type InMemoryStorage = ReturnType<typeof createInMemoryStorage>;

// ---------------------------------------------------------------------------
// テスト用DB & Auth のセットアップ
// ---------------------------------------------------------------------------
const MIGRATIONS_DIR = path.resolve(__dirname, "../../migrations");

/**
 * _journal.json の順序どおりに全マイグレーションSQLを読み込み、
 * breakpoint マーカーで連結した1つのSQL文字列を返す。
 * （word / word_meaning / 学習系テーブルもテストDBに作成するため）
 */
function loadAllMigrationsSql(): string {
	const journal = JSON.parse(
		fs.readFileSync(path.join(MIGRATIONS_DIR, "meta/_journal.json"), "utf-8"),
	) as { entries: { tag: string }[] };

	return journal.entries
		.map((entry) =>
			fs.readFileSync(path.join(MIGRATIONS_DIR, `${entry.tag}.sql`), "utf-8"),
		)
		.join("\n--> statement-breakpoint\n");
}

export interface TestContext {
	auth: Auth;
	db: ReturnType<typeof drizzle>;
	dbPath: string;
	storage: InMemoryStorage;
	cleanup: () => void;
}

/**
 * テスト用のAuth + DBインスタンスを生成する。
 * 各テストスイート（describe）ごとに呼び出して独立環境を確保する。
 */
export function createTestContext(): TestContext {
	// 一時ファイルDBを作成
	const dbPath = path.join(os.tmpdir(), `hudeato-test-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);

	const client = createClient({ url: `file:${dbPath}` });
	const db = drizzle(client, { schema });

	// マイグレーション適用（全migrationを_journal順に連結して実行）
	const migrationSql = loadAllMigrationsSql();
	// statement-breakpoint で分割して実行
	const statements = migrationSql
		.split("--\u003e statement-breakpoint")
		.map((s) => s.trim())
		.filter(Boolean);

	const storage = createInMemoryStorage();

	// 設定は本番と同じものを使い、相手（DB・保管先・R2）だけを手元のものにする
	const env = {
		BETTER_AUTH_BASE_URL: "http://localhost/api/auth",
		BETTER_AUTH_SECRET: "test-secret-key-for-integration-tests",
		IMAGES_BUCKET: createDiskR2(`${dbPath}-r2`),
	} as Bindings;
	const auth = createAuth({
		env,
		db,
		secondaryStorage: storage,
		rateLimit: false,
	});

	const cleanup = () => {
		try {
			client.close();
		} catch {
			// ignore
		}
		try {
			fs.unlinkSync(dbPath);
			// WAL/SHM files
			fs.unlinkSync(`${dbPath}-wal`);
			fs.unlinkSync(`${dbPath}-shm`);
		} catch {
			// ignore
		}
		fs.rmSync(`${dbPath}-r2`, { recursive: true, force: true });
		storage._clear();
	};

	return {
		auth,
		db,
		dbPath,
		storage,
		cleanup,
		/** @internal マイグレーション用 */
		_applyMigrations: async () => {
			for (const stmt of statements) {
				await client.execute(stmt);
			}
		},
	} as TestContext & { _applyMigrations: () => Promise<void> };
}
