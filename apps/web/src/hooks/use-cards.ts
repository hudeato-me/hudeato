import {
	useIsMutating,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { client } from "~/lib/api-client";
import { wordKeys } from "~/hooks/use-words";
import type { Card, CardScope, CardSwipeReq, CardsResponse } from "~/types";

// スワイプ記録が回数制限(429)で弾かれたことを表す。送り直しの対象を見分けるために使う。
class SwipeRateLimitedError extends Error {
	constructor() {
		super("Too Many Requests");
		this.name = "SwipeRateLimitedError";
	}
}
// 送り直す回数。1・2・4・8秒と間を空け、合計15秒まで待つ。
const SWIPE_RATE_LIMIT_RETRIES = 4;

// スワイプ記録の mutation を識別するキー（送信中かどうかの判定に使う）
const swipeMutationKey = ["cards", "swipe"] as const;
// カードのクエリキー（use-quiz.ts の流儀に合わせたファクトリ）
export const cardKeys = {
	all: ["cards"] as const,
	deck: (wordSetId: string, scope: CardScope) =>
		["cards", "deck", wordSetId, scope] as const,
};

// デッキ取得の実処理。出題順の単語IDを全部と、先頭ぶんのカードの中身が返る。
const fetchCardDeck = async (
	wordSetId: string,
	scope: CardScope,
): Promise<CardsResponse> => {
	const res = await client.api.v1.cards[":setId"].$get({
		param: { setId: wordSetId },
		query: { scope },
	});
	if (!res.ok) {
		const err = (await res.json()) as { error?: string };
		throw new Error(err.error ?? `API Error: ${res.status}`);
	}
	return res.json();
};

// カードの中身を一度に取る枚数（API の CARD_PAGE_SIZE と揃える）
export const CARD_PAGE_SIZE = 100;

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
	if (!res.ok) {
		const err = (await res.json()) as { error?: string };
		throw new Error(err.error ?? `API Error: ${res.status}`);
	}
	return (await res.json()).cards;
};

// カードデッキの取得。開始画面で範囲を選んでから取りに行くため、
// 明示的に enabled を渡して制御する（scope ごとにキャッシュを分ける）。
// デッキの中身はスワイプのたびに変わる（覚えた言葉は「未習得」から外れる）ので、
// キャッシュを新しいものとして扱わず、始めるたびに必ず取り直す（staleTime: 0）。
export const useCardDeck = (
	wordSetId: string,
	scope: CardScope,
	enabled: boolean,
) =>
	useQuery({
		queryKey: cardKeys.deck(wordSetId, scope),
		queryFn: () => fetchCardDeck(wordSetId, scope),
		enabled: enabled && !!wordSetId,
		staleTime: 0,
	});

// 編集後に1枚分の最新内容を取り直す。対象が消えていた場合（削除など）は null を返す。
export const refetchCard = async (wordSetId: string, wordId: string) => {
	const cards = await fetchCardsByIds(wordSetId, [wordId]);
	return cards[0] ?? null;
};

// スワイプ結果の記録。カードは指を離した瞬間に次へ進むため、記録はバックグラウンドで送る。
// デッキキャッシュ（表示中の isMastered/isRemembered）を楽観更新し、失敗したら元に戻す。
export const useSwipeCard = (wordSetId: string, scope: CardScope) => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationKey: swipeMutationKey,
		mutationFn: async (data: CardSwipeReq) => {
			const res = await client.api.v1.cards[":setId"].swipe.$post({
				param: { setId: wordSetId },
				json: data,
			});
			// 429 はレート制限のミドルウェアが返すため、ルートの型には現れない
			if ((res.status as number) === 429) throw new SwipeRateLimitedError();
			if (!res.ok) {
				const err = (await res.json()) as { error?: string };
				throw new Error(err.error ?? `API Error: ${res.status}`);
			}
			return res.json();
		},
		// 回数制限で弾かれた記録は、少し待って送り直す（黙って捨てると学習の記録が消える）
		retry: (failureCount, error) =>
			error instanceof SwipeRateLimitedError &&
			failureCount < SWIPE_RATE_LIMIT_RETRIES,
		retryDelay: (attemptIndex) => 1000 * 2 ** attemptIndex,
		onMutate: async (data) => {
			const queryKey = cardKeys.deck(wordSetId, scope);
			// 進行中の再取得が楽観更新のあとに解決して上書きするのを防ぐ
			await queryClient.cancelQueries({ queryKey });

			const previous = queryClient.getQueryData<CardsResponse>(queryKey);
			// ロールバック用に、この単語1件分の状態だけを控える。
			// スワイプは連続で投げられるため、スナップショット全体を書き戻すと
			// 後続の別カードの楽観更新まで巻き戻してしまう。
			const previousCard = previous?.cards.find(
				(card) => card.wordId === data.wordId,
			);
			if (!previous) return { previousCard };

			// 評価は単語単位なので、配下の全ての意味に同じ結果を当てる（サーバーと同じ導出）
			queryClient.setQueryData<CardsResponse>(queryKey, {
				...previous,
				cards: previous.cards.map((card) =>
					card.wordId === data.wordId
						? {
								...card,
								isMastered: data.remembered,
								meanings: card.meanings.map((meaning) => ({
									...meaning,
									isRemembered: data.remembered,
								})),
							}
						: card,
				),
			});
			return { previousCard };
		},
		onError: (_error, _data, context) => {
			const previousCard = context?.previousCard;
			if (!previousCard) return;

			// 失敗した単語だけを元に戻す（他のカードの楽観更新はそのまま残す）
			queryClient.setQueryData<CardsResponse>(
				cardKeys.deck(wordSetId, scope),
				(current) =>
					current
						? {
								...current,
								cards: current.cards.map((card) =>
									card.wordId === previousCard.wordId ? previousCard : card,
								),
							}
						: current,
			);
		},
	});
};

// スワイプの記録がまだサーバーへ送信中かどうか。
// 最後の1枚を送った直後に次のデッキを取ると、その1枚が反映される前の内容が返るため、
// 送信が終わるまでデッキの取得を待たせるのに使う。
// オフラインで保留になった記録（isPaused）は数えない。保留分はアプリを開き直しても
// 残り続けることがあり、数えると「始める」を押しても永久に始まらなくなる。
export const useIsSwipePending = () =>
	useIsMutating({
		mutationKey: swipeMutationKey,
		predicate: (mutation) => !mutation.state.isPaused,
	}) > 0;

// セッション終了時に呼ぶ無効化フック。isRemembered/isMastered がスワイプで変わるため、
// 一覧・ダッシュボード・もう一方の scope のデッキを更新する。
export const useInvalidateAfterCards = () => {
	const queryClient = useQueryClient();
	return (wordSetId: string) => {
		queryClient.invalidateQueries({ queryKey: wordKeys.bySet(wordSetId) });
		queryClient.invalidateQueries({ queryKey: wordKeys.dashboard(wordSetId) });
		queryClient.invalidateQueries({ queryKey: cardKeys.all });
	};
};
