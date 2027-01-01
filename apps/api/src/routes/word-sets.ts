import { Hono } from "hono";
import { Bindings, WordsRouteVariables } from "../types";
import { getImageKeysForSet, getWordSets, createWordSet, updateWordSet, removeWordSet } from "../modules/word/service";
import { deleteImage, isOwnObject } from "../modules/upload/service";
import { assertCanCreateSet } from "../modules/billing/limits";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { WordSetCreateRequestSchema, WordSetUpdateRequestSchema } from "@hudeato/schema";
import { handleZodError } from "../utils/error-validator";

const wordSets = new Hono<{ Bindings: Bindings; Variables: WordsRouteVariables }>()

	// ユーザーのwordSet一覧を取得
	.get("/", async (c) => {
		const result = await getWordSets(
			c.get("db"),
			c.get("userId"),
		);
		return c.json(result);
	})
	// wordSet作成
	.post(
		"/",
		zValidator("json", WordSetCreateRequestSchema, handleZodError),
		async (c) => {
			const userId = c.get("userId");
			const release = await assertCanCreateSet({ env: c.env, db: c.get("db") }, userId);
			const result = await createWordSet(c.get("db"), userId, c.req.valid("json"))
				.finally(release);
			if (!result) {
				return c.json({ error: "指定されたプリセットが見つかりません" } as const, 404);
			}
			return c.json({ error: null, data: result } as const, 201);
		}
	)
	// wordSet更新 (名前と設定)
	.put(
		"/:setId",
		zValidator("param", z.object({ setId: z.string() }), handleZodError),
		zValidator("json", WordSetUpdateRequestSchema, handleZodError),
		async (c) => {
			const { setId } = c.req.valid("param");
			const { name, settings } = c.req.valid("json");
			await updateWordSet(
				c.get("db"),
				c.get("userId"),
				setId,
				name,
				settings ? JSON.stringify(settings) : undefined
			);
			return c.json({ error: null, data: { success: true } } as const);
		}
	)
	// wordSet削除
	.delete(
		"/:setId",
		zValidator("param", z.object({ setId: z.string() }), handleZodError),
		async (c) => {
			const { setId } = c.req.valid("param");
			const db = c.get("db");
			const userId = c.get("userId");
			const bucket = c.env.IMAGES_BUCKET;

			const imageKeys = (await getImageKeysForSet(db, userId, setId)).filter((key) =>
				isOwnObject(userId, key),
			);

			await removeWordSet(db, userId, setId);

			if (imageKeys.length > 0) {
				Promise.allSettled(imageKeys.map((k) => deleteImage(bucket, k))).catch(() => { });
			}

			return c.json({ error: null, data: { success: true } } as const);
		}
	);

export default wordSets;
