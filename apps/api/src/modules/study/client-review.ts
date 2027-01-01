import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import { clientReview } from "../../db";
import { Db } from "../../types/words-route-type";

// 学習の記録（単語帳のスワイプ・クイズの回答）の送り直しを見分ける。
// ID はクライアントが作るため、必ず userId と組で扱う。
export type ClientReviewKey = { userId: string; id: string };

// 別の記録に使った ID が来たとき
export const clientReviewConflict = () =>
	new HTTPException(409, {
		res: Response.json({ error: "Conflict", data: null }, { status: 409 }),
	});

// 同じ ID で記録済みなら、そのときの言葉と応答を返す。
// 別の種類の記録だった ID は、response が null になる。
export const findClientReview = async <Schema extends z.ZodTypeAny>(
	db: Pick<Db, "select">,
	key: ClientReviewKey,
	responseSchema: Schema,
): Promise<{ wordId: string; response: z.infer<Schema> | null } | undefined> => {
	const [recorded] = await db
		.select({ wordId: clientReview.wordId, response: clientReview.response })
		.from(clientReview)
		.where(
			and(
				eq(clientReview.userId, key.userId),
				eq(clientReview.clientReviewId, key.id),
			),
		);
	if (!recorded) return undefined;
	const parsed = responseSchema.safeParse(recorded.response);
	return { wordId: recorded.wordId, response: parsed.success ? parsed.data : null };
};

export const saveClientReview = async (
	db: Pick<Db, "insert">,
	key: ClientReviewKey,
	wordId: string,
	response: unknown,
) => {
	await db.insert(clientReview).values({
		userId: key.userId,
		clientReviewId: key.id,
		wordId,
		response,
	});
};
