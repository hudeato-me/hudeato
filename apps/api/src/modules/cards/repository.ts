import { and, asc, eq, inArray, notInArray, or, sql } from "drizzle-orm";
import { CardSwipeResponseSchema, type StudyScope } from "@hudeato/schema";
import { clientReview, reviewLog, reviewState, word, wordMeaning } from "../../db";
import { Db } from "../../types/words-route-type";
import {
	answerableMeaning,
	recalcMasteredInTx,
	saveReviewInTx,
	studyPriority,
} from "../study/repository";
import {
	SwipePreviousStateSchema,
	type SwipePreviousState,
} from "./previous-state";

// フラッシュカード(P3)のデッキ取得クエリを定義する。
// カードは単語1枚で、裏面に配下の全ての意味を並べるため、単語と意味をまとめて取得する。

// デッキ全体の単語IDを出題順で取得する（中身は取らない）。
// scope=all        … セット内の全ての言葉
// scope=unmastered … 未習得(word.isMastered=false)の言葉のみ
// userId / wordSetId スコープで必ず絞り、出題順（study/repository.ts の studyPriority）で返す。
// 言葉の順位は、配下の意味のうち最も優先度が高いもので決める。
// 表示できる意味を1件も持たない単語はカードとして成立しないため、対象に含めない。
export const findCardDeckWordIds = async (
	db: Db,
	userId: string,
	wordSetId: string,
	scope: StudyScope,
	now: Date = new Date(),
): Promise<string[]> => {
	const conditions = [eq(word.userId, userId), eq(word.wordSetId, wordSetId)];
	if (scope === "unmastered") {
		conditions.push(eq(word.isMastered, false));
	}

	const orderedIds = await db
		.select({ id: word.id })
		.from(word)
		.innerJoin(
			wordMeaning,
			and(eq(wordMeaning.wordId, word.id), answerableMeaning),
		)
		.leftJoin(reviewState, eq(reviewState.meaningId, wordMeaning.id))
		.where(and(...conditions))
		.groupBy(word.id)
		.orderBy(sql`min(${studyPriority(now)})`, asc(word.createdAt));

	return orderedIds.map((row) => row.id);
};

// 指定した単語を意味つきで取得し、渡された ID の順で返す（意味は slot 昇順）。
// userId / wordSetId スコープで必ず絞るため、他人や別セットの ID を渡しても返らない。
export const findCardWordsByIds = async (
	db: Db,
	userId: string,
	wordSetId: string,
	wordIds: string[],
) => {
	if (wordIds.length === 0) return [];

	const words = await db.query.word.findMany({
		where: and(
			eq(word.userId, userId),
			eq(word.wordSetId, wordSetId),
			inArray(word.id, wordIds),
		),
		columns: {
			id: true,
			text: true,
			locationLabel: true,
			imageKey: true,
			isMastered: true,
		},
		with: {
			meanings: {
				orderBy: [asc(wordMeaning.slot)],
				columns: {
					id: true,
					slot: true,
					meaning: true,
					partOfSpeech: true,
					phonetic: true,
					example: true,
					collocation: true,
					synonym: true,
					etymology: true,
					source: true,
					isRemembered: true,
				},
			},
		},
	});

	// IN 句の結果は順不同なので、渡された順に並べ直す
	const position = new Map(wordIds.map((id, index) => [id, index]));
	return words.sort((a, b) => position.get(a.id)! - position.get(b.id)!);
};

// ---------------------------------------------------------------------------
// スワイプ記録。
// ---------------------------------------------------------------------------

// 送り直しを見分ける鍵。ID はクライアントが作るため、必ず userId と組で扱う
export type ClientReviewKey = { userId: string; id: string };

const RecordedSwipeSchema = CardSwipeResponseSchema.omit({ success: true });

// 同じ clientReviewId で記録済みなら、そのときの言葉と応答を返す
export const findRecordedSwipe = async (
	db: Pick<Db, "select">,
	key: ClientReviewKey,
) => {
	const [recorded] = await db
		.select({ wordId: clientReview.wordId, response: clientReview.response })
		.from(clientReview)
		.where(
			and(
				eq(clientReview.userId, key.userId),
				eq(clientReview.clientReviewId, key.id),
			),
		);
	return (
		recorded && {
			wordId: recorded.wordId,
			response: RecordedSwipeSchema.parse(recorded.response),
		}
	);
};

// カードのスワイプ結果を1トランザクションで記録する。
// カードは単語1枚・評価も単語単位なので、配下の meaning に同じ結果を適用する。
// ただし対象はカードに表示された意味だけ（空欄の意味は裏面に出ないため、
// ユーザーが見ていない行を「覚えた」にして習得済みへ押し上げてしまわないようにする）。
// (a) 各 meaning に review_log 追記 + review_state 更新（study.saveReviewInTx を共有）
// (b) 全 meaning の isRemembered を remembered で更新
// (c) word.isMastered を再計算（study.recalcMasteredInTx を共有）
// review_log は meaning 単位で残すため、単語の意味数だけ行が増える（P4 の入力として必要）。
// 各 review_log には変更前の状態を残す（取り消しで戻すため）。
// 呼び出し元で対象 word の所有確認を済ませている前提。
// 表示できる意味を1件も持たない単語（デッキに出ないはず）の場合は
// 何も記録せず isRemembered=false と空の reviewLogIds を返す。
// clientReview を渡すと、同じ ID の2回目以降は何も変えず最初の応答を返す。
export const saveCardSwipe = async (
	db: Db,
	params: { wordId: string; remembered: boolean },
	key?: ClientReviewKey,
) => {
	return db.transaction(async (tx) => {
		if (key) {
			// 送り直しが重なっても、書き込みは順に進むのでここで気づける
			const recorded = await findRecordedSwipe(tx, key);
			if (recorded) return recorded.response;
		}
		const remember = async (response: {
			isRemembered: boolean;
			isMastered: boolean;
			reviewLogIds: string[];
		}) => {
			if (key) {
				await tx.insert(clientReview).values({
					userId: key.userId,
					clientReviewId: key.id,
					wordId: params.wordId,
					response,
				});
			}
			return response;
		};

		// 変更前の状態も同じ1回の問い合わせで読み、スワイプの往復を増やさない
		const meanings = await tx
			.select({
				id: wordMeaning.id,
				isRemembered: wordMeaning.isRemembered,
				isMastered: word.isMastered,
				lastReviewedAt: word.lastReviewedAt,
				state: {
					meaningId: reviewState.meaningId,
					nextReviewAt: reviewState.nextReviewAt,
					intervalDays: reviewState.intervalDays,
					easeFactor: reviewState.easeFactor,
					rememberedAt: reviewState.rememberedAt,
				},
			})
			.from(wordMeaning)
			.innerJoin(word, eq(word.id, wordMeaning.wordId))
			.leftJoin(reviewState, eq(reviewState.meaningId, wordMeaning.id))
			.where(and(eq(wordMeaning.wordId, params.wordId), answerableMeaning))
			.orderBy(asc(wordMeaning.slot));

		if (meanings.length === 0) {
			return remember({ isRemembered: false, isMastered: false, reviewLogIds: [] });
		}

		const swipeId = crypto.randomUUID();
		const reviewLogIds: string[] = [];
		for (const meaning of meanings) {
			const previousState: SwipePreviousState = {
				swipeId,
				isRemembered: meaning.isRemembered,
				reviewState: meaning.state && {
					nextReviewAt: meaning.state.nextReviewAt?.getTime() ?? null,
					intervalDays: meaning.state.intervalDays,
					easeFactor: meaning.state.easeFactor,
					rememberedAt: meaning.state.rememberedAt?.getTime() ?? null,
				},
				word: {
					isMastered: meaning.isMastered,
					lastReviewedAt: meaning.lastReviewedAt?.getTime() ?? null,
				},
			};
			const logId = crypto.randomUUID();
			reviewLogIds.push(logId);
			await saveReviewInTx(tx, {
				logId,
				wordId: params.wordId,
				meaningId: meaning.id,
				mode: "flashcard",
				result: params.remembered ? "known" : "unknown",
				previousState,
			});
		}

		await tx
			.update(wordMeaning)
			.set({ isRemembered: params.remembered })
			.where(and(eq(wordMeaning.wordId, params.wordId), answerableMeaning));

		const isMastered = await recalcMasteredInTx(tx, params.wordId);

		return remember({ isRemembered: params.remembered, isMastered, reviewLogIds });
	});
};

// ---------------------------------------------------------------------------
// スワイプの取り消し。
// ---------------------------------------------------------------------------

export type UndoSwipeResult =
	| { status: "undone"; wordId: string; isMastered: boolean }
	// 記録が無い（取り消し済みを含む）か、そのユーザー・セットのものではない
	| { status: "notFound" }
	// 後から別のレビューがあるか、戻し方を持たない記録
	| { status: "conflict" };

const toDate = (milliseconds: number | null) =>
	milliseconds === null ? null : new Date(milliseconds);

// スワイプ1回分の記録を消し、変更前の状態に戻す（1トランザクション）。
// 戻せるのはその言葉の最新のスワイプだけ。順に取り消せば何回分でも戻れる。
export const undoCardSwipe = async (
	db: Db,
	params: {
		userId: string;
		wordSetId: string;
		reviewLogIds: string[];
	},
): Promise<UndoSwipeResult> => {
	const ids = [...new Set(params.reviewLogIds)];
	// rowid は記録した順に増える（同じミリ秒の記録も前後が分かる）
	const logRowId = sql<number>`${reviewLog}.rowid`;

	return db.transaction(async (tx) => {
		const logs = await tx
			.select({
				rowId: logRowId,
				wordId: reviewLog.wordId,
				meaningId: reviewLog.meaningId,
				previousState: reviewLog.previousState,
			})
			.from(reviewLog)
			.innerJoin(word, eq(word.id, reviewLog.wordId))
			.where(
				and(
					inArray(reviewLog.id, ids),
					eq(word.userId, params.userId),
					eq(word.wordSetId, params.wordSetId),
				),
			);
		if (logs.length !== ids.length) return { status: "notFound" };

		const targets: { meaningId: string; previous: SwipePreviousState }[] = [];
		for (const log of logs) {
			const parsed = SwipePreviousStateSchema.safeParse(log.previousState);
			if (!parsed.success) return { status: "conflict" };
			targets.push({ meaningId: log.meaningId, previous: parsed.data });
		}
		const [{ wordId }] = logs;
		const [{ previous }] = targets;
		const isSingleSwipe =
			logs.every((log) => log.wordId === wordId) &&
			targets.every((target) => target.previous.swipeId === previous.swipeId);
		if (!isSingleSwipe) return { status: "conflict" };

		// 後のレビューと、指定から漏れた同じスワイプの記録を探す
		const [blocking] = await tx
			.select({ id: reviewLog.id })
			.from(reviewLog)
			.where(
				and(
					eq(reviewLog.wordId, wordId),
					notInArray(reviewLog.id, ids),
					or(
						sql`${logRowId} > ${Math.max(...logs.map((log) => log.rowId))}`,
						sql`json_extract(${reviewLog.previousState}, '$.swipeId') = ${previous.swipeId}`,
					),
				),
			)
			.limit(1);
		if (blocking) return { status: "conflict" };

		for (const target of targets) {
			const before = target.previous.reviewState;
			if (before) {
				await tx
					.update(reviewState)
					.set({
						nextReviewAt: toDate(before.nextReviewAt),
						intervalDays: before.intervalDays,
						easeFactor: before.easeFactor,
						rememberedAt: toDate(before.rememberedAt),
					})
					.where(eq(reviewState.meaningId, target.meaningId));
			} else {
				// このスワイプが最初のレビューだった
				await tx
					.delete(reviewState)
					.where(eq(reviewState.meaningId, target.meaningId));
			}
			await tx
				.update(wordMeaning)
				.set({ isRemembered: target.previous.isRemembered })
				.where(eq(wordMeaning.id, target.meaningId));
		}

		await tx
			.update(word)
			.set({
				isMastered: previous.word.isMastered,
				lastReviewedAt: toDate(previous.word.lastReviewedAt),
			})
			.where(eq(word.id, wordId));
		await tx.delete(reviewLog).where(inArray(reviewLog.id, ids));

		return { status: "undone", wordId, isMastered: previous.word.isMastered };
	});
};
