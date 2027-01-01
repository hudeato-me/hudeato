import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import {
	CardsBatchRequestSchema,
	CardsQuerySchema,
	CardSwipeRequestSchema,
	CardUndoRequestSchema,
	type CardsBatchResponse,
	type CardsResponse,
	type CardSwipeResponse,
	type CardUndoResponse,
} from "@hudeato/schema";
import { Bindings, WordsRouteVariables } from "../types";
import { findWordForUser } from "../modules/study/repository";
import { findRecordedSwipe } from "../modules/cards/repository";
import {
	generateCardDeck,
	loadCards,
	recordCardSwipe,
	undoSwipe,
} from "../modules/cards/service";
import { handleZodError } from "../utils/error-validator";

// フラッシュカード(単語帳)API。
// マウント: /api/v1/cards
const cards = new Hono<{ Bindings: Bindings; Variables: WordsRouteVariables }>()
	// カードデッキを取得（scope=all|unmastered）。
	// 出題順の単語IDを全部と、先頭 limit 枚ぶんの中身を返す。
	.get(
		"/:setId",
		zValidator("param", z.object({ setId: z.string() }), handleZodError),
		zValidator("query", CardsQuerySchema, handleZodError),
		async (c) => {
			const { setId } = c.req.valid("param");
			const { scope, limit } = c.req.valid("query");
			const result = await generateCardDeck(
				c.get("db"),
				c.get("userId"),
				setId,
				scope,
				limit,
			);
			return c.json(result satisfies CardsResponse);
		},
	)
	// 指定した単語のカードの中身を取得（デッキの続き・編集後の取り直し）。
	// 読み取りだが、ID を最大100件渡すため POST にしている。
	.post(
		"/:setId/batch",
		zValidator("param", z.object({ setId: z.string() }), handleZodError),
		zValidator("json", CardsBatchRequestSchema, handleZodError),
		async (c) => {
			const { setId } = c.req.valid("param");
			const { wordIds } = c.req.valid("json");
			const result = await loadCards(
				c.get("db"),
				c.get("userId"),
				setId,
				wordIds,
			);
			return c.json(result satisfies CardsBatchResponse);
		},
	)
	// スワイプ結果を記録（右=知っている / 左=まだ知らない。単語単位で全意味に適用）
	.post(
		"/:setId/swipe",
		zValidator("param", z.object({ setId: z.string() }), handleZodError),
		zValidator("json", CardSwipeRequestSchema, handleZodError),
		async (c) => {
			const { setId } = c.req.valid("param");
			const body = c.req.valid("json");
			const db = c.get("db");
			const userId = c.get("userId");
			const key = body.clientReviewId
				? { userId, id: body.clientReviewId }
				: undefined;

			// 送り直しは、その後に言葉が消えていても記録済みとして返す（鍵は本人のものしか引けない）
			const recorded = key && (await findRecordedSwipe(db, key));
			if (recorded) {
				if (recorded.wordId !== body.wordId || !recorded.response) {
					return c.json({ error: "Conflict", data: null } as const, 409);
				}
				return c.json(
					{ success: true, ...recorded.response } satisfies CardSwipeResponse,
					201,
				);
			}

			// 対象の単語がログインユーザー・セットに属するか確認
			const owned = await findWordForUser(db, userId, setId, body.wordId);
			if (!owned) {
				return c.json({ error: "Not Found", data: null } as const, 404);
			}

			const result = await recordCardSwipe(db, body, key);
			return c.json(
				{ success: true, ...result } satisfies CardSwipeResponse,
				201,
			);
		},
	)
	// 直前のスワイプを取り消す（後から別のレビューがあれば 409）
	.post(
		"/:setId/undo",
		zValidator("param", z.object({ setId: z.string() }), handleZodError),
		zValidator("json", CardUndoRequestSchema, handleZodError),
		async (c) => {
			const { setId } = c.req.valid("param");
			const { reviewLogIds } = c.req.valid("json");
			const result = await undoSwipe(
				c.get("db"),
				c.get("userId"),
				setId,
				reviewLogIds,
			);
			if (result.status === "notFound") {
				return c.json({ error: "Not Found", data: null } as const, 404);
			}
			if (result.status === "conflict") {
				return c.json({ error: "Conflict", data: null } as const, 409);
			}
			return c.json({
				success: true,
				wordId: result.wordId,
				isMastered: result.isMastered,
			} satisfies CardUndoResponse);
		},
	);

export default cards;
