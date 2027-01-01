import { CARD_PAGE_SIZE, type Card, type CardsResponse, type StudyScope } from "@hudeato/schema";
import { client } from "~/lib/api-client";
import { readJson } from "~/lib/api-error";

// 単語帳のデッキ。中身はスワイプのたびに変わる（覚えた言葉は「未習得」から外れる）ので、
// 貯めておかず、めくり始めるたびに取り直す。

/** 出題順の単語IDを全部と、先頭ぶんのカードの中身が返る */
export const fetchCardDeck = async (wordSetId: string, scope: StudyScope) =>
	readJson<CardsResponse>(
		await client.api.v1.cards[":setId"].$get({
			param: { setId: wordSetId },
			query: { scope },
		}),
	);

// 指定した単語のカードの中身を取得する（デッキの続き・編集後の取り直し）。
// 渡した順で返る。カードとして成立しない・消えた単語は含まれない。
// 一度に渡せるのは CARD_PAGE_SIZE 件まで。
export const fetchCardsByIds = async (
	wordSetId: string,
	wordIds: string[],
): Promise<Card[]> => {
	const res = await client.api.v1.cards[":setId"].batch.$post({
		param: { setId: wordSetId },
		json: { wordIds },
	});
	return (await readJson<{ cards: Card[] }>(res)).cards;
};

export { CARD_PAGE_SIZE };
