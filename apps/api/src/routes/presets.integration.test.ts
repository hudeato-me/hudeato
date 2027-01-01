import {
	DEFAULT_FIELD_SETTINGS,
	parseFieldSettings,
	WordSetPresetsResponseSchema,
} from "@hudeato/schema";
import { and, eq } from "drizzle-orm";
import type { Hono } from "hono";
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { wordSet, wordSetPreset, wordSetPresetExample } from "../db";
import {
	createStudyTestApp,
	createTestDb,
	requestJson,
	requestWithSession,
	signUpAndGetSession,
} from "../test/helpers";
import { createTestContext, type TestContext } from "../test/setup";

describe("プリセット", () => {
	let ctx: TestContext;
	let app: Hono;
	let db: ReturnType<typeof createTestDb>;
	let cookie: string;

	beforeEach(async () => {
		ctx = createTestContext();
		await (
			ctx as TestContext & { _applyMigrations: () => Promise<void> }
		)._applyMigrations();
		app = createStudyTestApp(ctx) as unknown as Hono;
		db = createTestDb(ctx);
		({ cookie } = await signUpAndGetSession(app));
	});

	afterEach(() => {
		vi.restoreAllMocks();
		ctx.cleanup();
	});

	const getPresets = async () => {
		const res = await requestWithSession(app, "/api/v1/presets", cookie);
		expect(res.status).toBe(200);
		return WordSetPresetsResponseSchema.parse(await res.json()).presets;
	};
	const getPresetIds = async () => (await getPresets()).map((p) => p.id);
	const createSet = (body: unknown) =>
		requestJson(app, "POST", "/api/v1/sets", cookie, body);

	describe("GET /presets", () => {
		it("ログインしていなければ 401", async () => {
			expect((await app.request("/api/v1/presets")).status).toBe(401);
		});

		it("公開中のものだけを並び順どおりに、例の言葉3つと一緒に返す", async () => {
			const presets = await getPresets();
			expect(presets.map((p) => p.id)).toEqual([
				"english",
				"japanese",
				"kanji",
				"hobby",
			]);
			expect(presets[0].examples.map((e) => e.text)).toEqual([
				"serendipity",
				"resilient",
				"ephemeral",
			]);
		});

		it("最初に入れたプリセットは、非公開のものも含めて全部正しい形になっている", async () => {
			await db.update(wordSetPreset).set({ isPublished: true });
			expect(await getPresetIds()).toHaveLength(5);
		});

		it.each([
			["知らない項目がある", ["meaning", "typo"]],
			["同じ項目が2回ある", ["meaning", "example", "example"]],
			["先頭が意味ではない", ["example", "meaning"]],
			["項目が空", []],
		])("%s プリセットだけを除いて、ほかは返す", async (_, visibleFields) => {
			const logged = vi.spyOn(console, "error").mockImplementation(() => {});
			await db
				.update(wordSetPreset)
				.set({ visibleFields: visibleFields as never })
				.where(eq(wordSetPreset.id, "japanese"));

			expect(await getPresetIds()).toEqual(["english", "kanji", "hobby"]);
			expect(logged).toHaveBeenCalledOnce();
		});

		it("例の言葉が3つそろっていないプリセットは返さない", async () => {
			vi.spyOn(console, "error").mockImplementation(() => {});
			await db
				.delete(wordSetPresetExample)
				.where(
					and(
						eq(wordSetPresetExample.presetId, "kanji"),
						eq(wordSetPresetExample.position, 3),
					),
				);
			expect(await getPresetIds()).not.toContain("kanji");
		});
	});

	describe("POST /sets", () => {
		const findOnlySet = async () => {
			const rows = await db.select().from(wordSet);
			expect(rows).toHaveLength(1);
			return rows[0];
		};

		it("プリセットの項目をコピーし、残りの項目は非表示で後ろに置く", async () => {
			const res = await createSet({ name: "漢字ノート", presetId: "kanji" });
			expect(res.status).toBe(201);

			const created = await findOnlySet();
			expect(created).toMatchObject({ name: "漢字ノート", presetId: "kanji" });
			const settings = parseFieldSettings(created.settings);
			expect(settings.filter((f) => f.visible).map((f) => f.key)).toEqual([
				"meaning",
				"example",
				"etymology",
			]);
			expect(settings.map((f) => f.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
		});

		it("あとでプリセットを編集・削除しても、作成済みのセットは変わらない", async () => {
			await createSet({ name: "漢字ノート", presetId: "kanji" });
			const before = await findOnlySet();

			await db
				.update(wordSetPreset)
				.set({ visibleFields: ["meaning"] })
				.where(eq(wordSetPreset.id, "kanji"));
			expect(await findOnlySet()).toEqual(before);

			await db.delete(wordSetPreset).where(eq(wordSetPreset.id, "kanji"));
			expect(await findOnlySet()).toEqual({ ...before, presetId: null });
		});

		it("プリセットなしでも今までどおり作れる", async () => {
			expect((await createSet({ name: "ノート" })).status).toBe(201);
			expect(await findOnlySet()).toMatchObject({
				presetId: null,
				settings: null,
			});
		});

		it.each(["french", "missing"])(
			"非公開や存在しないプリセット（%s）では作らない",
			async (presetId) => {
				expect((await createSet({ name: "ノート", presetId })).status).toBe(404);
				expect(await db.select().from(wordSet)).toHaveLength(0);
			},
		);
	});

	describe("PUT /sets/:setId", () => {
		it("以前の形式（label と type つき）で送られても保存できる", async () => {
			await createSet({ name: "ノート" });
			const [{ id }] = await db.select().from(wordSet);
			const res = await requestJson(app, "PUT", `/api/v1/sets/${id}`, cookie, {
				name: "ノート",
				settings: [
					{ key: "meaning", label: "Meaning", type: "textarea", visible: true, order: 1 },
				],
			});
			expect(res.status).toBe(200);
			const [saved] = await db.select().from(wordSet);
			expect(JSON.parse(saved.settings!)).toEqual([
				{ key: "meaning", visible: true, order: 1 },
			]);
		});
	});

	it("壊れた設定は既定の設定として読む", () => {
		expect(parseFieldSettings("{")).toEqual(DEFAULT_FIELD_SETTINGS);
		expect(parseFieldSettings(null)).toEqual(DEFAULT_FIELD_SETTINGS);
	});

	it("docs/presets.md の SQL がそのまま動く", async () => {
		const doc = fs.readFileSync(
			path.resolve(__dirname, "../../../../docs/presets.md"),
			"utf-8",
		);
		const sqlBlock = doc.match(/```sql\n([\s\S]*?)```/)![1];
		await db.$client.executeMultiple(sqlBlock);
		await db
			.update(wordSetPreset)
			.set({ isPublished: true })
			.where(eq(wordSetPreset.id, "homophone"));

		expect(await getPresetIds()).toEqual([
			"hobby",
			"english",
			"japanese",
			"kanji",
			"french",
			"homophone",
		]);
	});
});
