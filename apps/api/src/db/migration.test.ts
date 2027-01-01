import { createClient, type Client } from "@libsql/client";
import { passkey as passkeyPlugin } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getTableColumns } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "./index";

// ===========================================================================
// 既存データがある DB にマイグレーションを当てても、データが残ることを確かめる。
// 本番と同じ drizzle の migrator で、途中まで当てた状態を作ってから残りを当てる。
// ===========================================================================

const MIGRATIONS_DIR = path.resolve(__dirname, "../../migrations");
// この番号より後のマイグレーションを「これから当てる分」とする
const LAST_APPLIED_INDEX = 10;

let workDir: string;
let client: Client;

const seedStatements = [
	`INSERT INTO user (id, name, email) VALUES ('u1', 'Existing', 'existing@example.com')`,
	`INSERT INTO account (id, account_id, provider_id, user_id, updated_at) VALUES ('a1', 'u1', 'credential', 'u1', 1)`,
	`INSERT INTO word_set (id, user_id, name, preset_id) VALUES ('set1', 'u1', 'Set', (SELECT id FROM word_set_preset LIMIT 1))`,
	`INSERT INTO word (id, user_id, word_set_id, text) VALUES ('w1', 'u1', 'set1', 'ephemeral')`,
	`INSERT INTO word_meaning (id, word_id, meaning, slot) VALUES ('m1', 'w1', '短命な', 1)`,
	`INSERT INTO review_state (meaning_id, interval_days, next_review_at) VALUES ('m1', 3, 4102444800000)`,
	`INSERT INTO review_log (id, word_id, meaning_id, mode, result) VALUES ('r1', 'w1', 'm1', 'flashcard', 'known')`,
	`INSERT INTO quiz_session (id, user_id, word_set_id, scope, direction, time_limit_seconds, correct_count, total_count, items_json) VALUES ('q1', 'u1', 'set1', 'all', 'wordToMeaning', 10, 1, 1, '[]')`,
];

const SEEDED_TABLES = [
	"user",
	"account",
	"word_set",
	"word",
	"word_meaning",
	"review_state",
	"review_log",
	"quiz_session",
	"word_set_preset",
	"word_set_preset_example",
];

const countRows = async (table: string) => {
	const result = await client.execute(`SELECT count(*) AS n FROM "${table}"`);
	return Number(result.rows[0].n);
};

// journal を途中で切ったマイグレーションの写しを作る
const copyMigrationsUpTo = (lastIndex: number) => {
	const target = path.join(workDir, "migrations");
	fs.cpSync(MIGRATIONS_DIR, target, { recursive: true });
	const journalPath = path.join(target, "meta/_journal.json");
	const journal = JSON.parse(fs.readFileSync(journalPath, "utf-8")) as {
		entries: { idx: number }[];
	};
	journal.entries = journal.entries.filter((entry) => entry.idx <= lastIndex);
	fs.writeFileSync(journalPath, JSON.stringify(journal));
	return target;
};

const countsBefore: Record<string, number> = {};
let migratedAt: number;

beforeAll(async () => {
	workDir = fs.mkdtempSync(path.join(os.tmpdir(), "hudeato-migration-"));
	client = createClient({ url: `file:${path.join(workDir, "test.db")}` });
	const db = drizzle(client);

	await migrate(db, {
		migrationsFolder: copyMigrationsUpTo(LAST_APPLIED_INDEX),
	});
	for (const statement of seedStatements) {
		await client.execute(statement);
	}
	for (const table of SEEDED_TABLES) {
		countsBefore[table] = await countRows(table);
	}

	migratedAt = Date.now();
	await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
});

afterAll(() => {
	client.close();
	fs.rmSync(workDir, { recursive: true, force: true });
});

describe("既存データがある状態からのマイグレーション", () => {
	it("どのテーブルの行も消えない", async () => {
		for (const table of SEEDED_TABLES) {
			expect(countsBefore[table], table).toBeGreaterThan(0);
			expect(await countRows(table), table).toBe(countsBefore[table]);
		}
		const violations = await client.execute("PRAGMA foreign_key_check");
		expect(violations.rows).toEqual([]);
	});

	it("既存ユーザーは初回の案内が済んだ扱いになる", async () => {
		const result = await client.execute(
			"SELECT onboarding_completed_at AS at FROM user WHERE id = 'u1'",
		);
		// 秒以下の丸めを許して、マイグレーション時刻が入っていること
		expect(Number(result.rows[0].at)).toBeGreaterThanOrEqual(migratedAt - 1000);
		expect(Number(result.rows[0].at)).toBeLessThanOrEqual(Date.now() + 1000);
	});

	it("後から登録したユーザーは案内が未完了になる", async () => {
		await client.execute(
			"INSERT INTO user (id, name, email) VALUES ('u2', 'New', 'new@example.com')",
		);
		const result = await client.execute(
			"SELECT onboarding_completed_at AS at FROM user WHERE id = 'u2'",
		);
		expect(result.rows[0].at).toBeNull();
	});

	it("既存のレビュー記録は取り消し用の状態を持たない", async () => {
		const result = await client.execute(
			"SELECT previous_state FROM review_log WHERE id = 'r1'",
		);
		expect(result.rows[0].previous_state).toBeNull();
	});

	it("ユーザーを消すと、追加したテーブルの行も消える", async () => {
		await client.execute(
			"INSERT INTO user (id, name, email) VALUES ('u3', 'Leaving', 'leaving@example.com')",
		);
		await client.execute(
			"INSERT INTO subscription (user_id, status) VALUES ('u3', 'active')",
		);
		await client.execute(
			"INSERT INTO ai_usage (user_id, month, count) VALUES ('u3', '2027-01', 1)",
		);
		await client.execute(
			"INSERT INTO passkey (id, public_key, user_id, credential_id, counter, device_type, backed_up) VALUES ('p1', 'key', 'u3', 'cred', 0, 'singleDevice', 0)",
		);

		await client.execute("DELETE FROM user WHERE id = 'u3'");

		expect(await countRows("subscription")).toBe(0);
		expect(await countRows("ai_usage")).toBe(0);
		expect(await countRows("passkey")).toBe(0);
	});
});

describe("passkey テーブル", () => {
	const fields = passkeyPlugin().schema.passkey.fields;

	it("プラグインが使う列がそろい、必須の指定も一致する", () => {
		const columns = getTableColumns(schema.passkey);
		expect(Object.keys(columns).sort()).toEqual(
			["id", ...Object.keys(fields)].sort(),
		);
		for (const [name, field] of Object.entries(fields)) {
			expect(columns[name as keyof typeof columns].notNull, name).toBe(
				field.required,
			);
		}
	});

	it("better-auth のアダプタ経由で保存して読み戻せる", async () => {
		const auth = betterAuth({
			database: drizzleAdapter(drizzle(client, { schema }), {
				provider: "sqlite",
			}),
			plugins: [passkeyPlugin()],
			baseURL: "http://localhost",
			secret: "test-secret-key-for-migration-tests",
		});
		const { adapter } = await auth.$context;
		const data = {
			name: "MacBook",
			publicKey: "public-key",
			userId: "u1",
			credentialID: "credential-id",
			counter: 1,
			deviceType: "multiDevice",
			backedUp: true,
			transports: "internal",
			createdAt: new Date(1_800_000_000_000),
			aaguid: "aaguid",
		};

		await adapter.create({ model: "passkey", data });
		const saved = await adapter.findOne({
			model: "passkey",
			where: [{ field: "credentialID", value: "credential-id" }],
		});

		expect(saved).toEqual({ id: expect.any(String), ...data });
	});
});
