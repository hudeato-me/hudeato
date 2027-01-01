import type {
	Card,
	CardsBatchResponse,
	CardsResponse,
	CardSwipeRequest,
	CardSwipeResponse,
	StudyScope,
} from "@hudeato/schema";
import { Db } from "../../types/words-route-type";
import {
	findCardDeckWordIds,
	findCardWordsByIds,
	saveCardSwipe,
	undoCardSwipe,
} from "./repository";
import type { ClientReviewKey } from "../study/client-review";

// フラッシュカード(P3)のビジネスロジック層。

type CardWordRow = Awaited<ReturnType<typeof findCardWordsByIds>>[number];

// DB の行をカードに整える。
// 表示テキストは trim して返し、意味が空文字の行は裏面に空欄が並ぶだけなので除外する。
// その結果、意味が1件も残らない単語（AI補完待ちなど）はカードとして成立しないため落とす。
const toCards = (rows: CardWordRow[]): Card[] => {
	const cards: Card[] = [];
	for (const row of rows) {
		const text = row.text.trim();
		if (!text) continue;

		const meanings = row.meanings
			.filter((meaning) => meaning.meaning.trim() !== "")
			.map((meaning) => ({ ...meaning, meaning: meaning.meaning.trim() }));
		if (meanings.length === 0) continue;

		cards.push({
			wordId: row.id,
			text,
			locationLabel: row.locationLabel,
			imageKey: row.imageKey,
			isMastered: row.isMastered,
			meanings,
		});
	}
	return cards;
};

// カードデッキを生成する。
// デッキ全体の単語IDを出題順で返し、中身は先頭 limit 枚ぶんだけ付ける
// （大きなセットでも最初の応答を軽く保つ。続きは loadCards で取る）。
// 先頭 limit 件のうちカードとして成立しないものは落とすため、cards が limit を
// 下回ることはある。
export const generateCardDeck = async (
	db: Db,
	userId: string,
	wordSetId: string,
	scope: StudyScope,
	limit: number,
): Promise<CardsResponse> => {
	const wordIds = await findCardDeckWordIds(db, userId, wordSetId, scope);
	const rows = await findCardWordsByIds(
		db,
		userId,
		wordSetId,
		wordIds.slice(0, limit),
	);

	return { scope, wordIds, cards: toCards(rows) };
};

// 指定した単語のカードの中身を、渡された順で返す（デッキの続き・編集後の取り直し用）。
export const loadCards = async (
	db: Db,
	userId: string,
	wordSetId: string,
	wordIds: string[],
): Promise<CardsBatchResponse> => {
	const rows = await findCardWordsByIds(db, userId, wordSetId, wordIds);
	return { cards: toCards(rows) };
};

// カードのスワイプ結果（右=知っている / 左=まだ知らない）を記録し、
// 更新後の isRemembered / isMastered（Web の楽観更新の確定用）と、
// 取り消しに使うレビュー記録の ID を返す。
// 呼び出し側で対象 word の所有確認を済ませている前提（quiz.recordQuizAnswer と同様）。
export const recordCardSwipe = async (
	db: Db,
	params: CardSwipeRequest,
	key?: ClientReviewKey,
): Promise<Omit<CardSwipeResponse, "success">> => {
	return saveCardSwipe(
		db,
		{ wordId: params.wordId, remembered: params.remembered },
		key,
	);
};

// 直前のスワイプを取り消し、変更前の学習状態に戻す。
export const undoSwipe = async (
	db: Db,
	userId: string,
	wordSetId: string,
	reviewLogIds: string[],
) => undoCardSwipe(db, { userId, wordSetId, reviewLogIds });
