import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { user, word, wordMeaning, wordSet } from "../../db";
import { createTestDb } from "../../test/helpers";
import { createTestContext, type TestContext } from "../../test/setup";
import { answerableMeaning } from "../study/repository";

// 以前の画面は、意味が無いときに「意味なし」という文字列を保存していた

let db: ReturnType<typeof createTestDb>;

const rawMeaningOf = async (id: string) => {
	const [row] = await db
		.select({ value: sql<string>`meaning || ''` })
		.from(wordMeaning)
		.where(eq(wordMeaning.id, id));
	return row.value;
};

beforeAll(async () => {
	const ctx = createTestContext() as TestContext & {
		_applyMigrations: () => Promise<void>;
	};
	await ctx._applyMigrations();
	db = createTestDb(ctx);
	await db.insert(user).values({ id: "legacy-user", name: "Legacy", email: "legacy@example.com" });
	await db.insert(wordSet).values({ id: "legacy-set", userId: "legacy-user", name: "Legacy Set" });
	await db
		.insert(word)
		.values({ id: "legacy-word", userId: "legacy-user", wordSetId: "legacy-set", text: "legacy" });
	await db.run(
		sql`insert into word_meaning (id, word_id, slot, meaning) values ('legacy-saved', 'legacy-word', 1, '意味なし')`,
	);
});

describe("意味が無いことを表していた文字列", () => {
	it("保存済みの行は、空として読む", async () => {
		const found = await db.query.word.findFirst({
			where: eq(word.id, "legacy-word"),
			with: { meanings: true },
		});
		expect(found?.meanings.map((meaning) => meaning.meaning)).toEqual([""]);
	});

	it("保存済みの行は、出題や学習の対象にしない", async () => {
		const rows = await db
			.select({ id: wordMeaning.id })
			.from(wordMeaning)
			.where(answerableMeaning);
		expect(rows).toEqual([]);
	});

	it("新しく書こうとしても、空で保存する", async () => {
		await db
			.insert(wordMeaning)
			.values({ id: "legacy-new", wordId: "legacy-word", slot: 2, meaning: "意味なし" });
		expect(await rawMeaningOf("legacy-new")).toBe("");
	});
});
