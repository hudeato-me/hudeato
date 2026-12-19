import { and, asc, count, eq, ne, sql } from "drizzle-orm";
import type { ReviewMode, ReviewResult, StudyScope } from "@hudeato/schema";
import { reviewLog, reviewState, word, wordEmbedding, wordMeaning } from "../../db";
import { Db } from "../../types/words-route-type";
import { initialReviewSchedule, scheduleNextReview } from "./spaced-repetition";

// 学習(クイズ/カード)が共用する出題対象・レビュー記録のSQLクエリを定義する。

// 出題対象の単語ID群を抽出する。
// scope=all       … セット内の全ての言葉
// scope=unmastered … 未習得(isMastered=false)の言葉のみ
// userId スコープで必ず絞り、登録順(createdAt 昇順)で返す。
export const findTargetWordIds = async (
	db: Db,
	userId: string,
	wordSetId: string,
	scope: StudyScope,
): Promise<string[]> => {
	const conditions = [eq(word.userId, userId), eq(word.wordSetId, wordSetId)];
	if (scope === "unmastered") {
		conditions.push(eq(word.isMastered, false));
	}

	const rows = await db
		.select({ id: word.id })
		.from(word)
		.where(and(...conditions))
		.orderBy(asc(word.createdAt));

	return rows.map((r) => r.id);
};

// 指定の単語がそのユーザー・セットに属するか確認する（認可スコープ用）。
export const findWordForUser = async (
	db: Db,
	userId: string,
	wordSetId: string,
	wordId: string,
) => {
	return db.query.word.findFirst({
		where: and(
			eq(word.userId, userId),
			eq(word.wordSetId, wordSetId),
			eq(word.id, wordId),
		),
		columns: { id: true },
	});
};

// 指定の meaning がその単語に属するか確認する（review 記録の整合性確保）。
export const findMeaningForWord = async (
	db: Db,
	wordId: string,
	meaningId: string,
) => {
	return db.query.wordMeaning.findFirst({
		where: and(eq(wordMeaning.id, meaningId), eq(wordMeaning.wordId, wordId)),
		columns: { id: true },
	});
};

// 正答系の結果か（correct / known）。
const isPositiveResult = (result: ReviewResult) =>
	result === "correct" || result === "known";

// db.transaction のコールバックに渡される tx の型。
// saveReviewInTx を他モジュール（quiz の回答記録）から同一トランザクション内で
// 呼び出せるようにするため、外に切り出して名前を付けておく。
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// レビュー結果を記録する（トランザクション本体）。
// review_log への追記 + review_state の更新（間隔反復の次回出題日の算出）+
// word.lastReviewedAt 更新を行い、更新後の review_state を返す。
// 呼び出し元が既にトランザクション内にいる場合
// （例: quiz の回答記録で isRemembered/isMastered 更新と合成する場合）に使う。
// reviewedAt はレビューした時刻。省略時は現在時刻（テストで時刻を固定するための引数）。
export const saveReviewInTx = async (
	tx: Tx,
	params: {
		logId: string;
		wordId: string;
		meaningId: string;
		mode: ReviewMode;
		result: ReviewResult;
		reviewedAt?: Date;
	},
) => {
	const reviewedAt = params.reviewedAt ?? new Date();

	await tx.insert(reviewLog).values({
		id: params.logId,
		wordId: params.wordId,
		meaningId: params.meaningId,
		mode: params.mode,
		result: params.result,
		reviewedAt,
	});

	// 今の状態から次のスケジュールを計算して保存する（meaning 単位）。
	// 読んでから書くが、同じトランザクション内なので他の書き込みと混ざらない。
	const current = await tx.query.reviewState.findFirst({
		where: eq(reviewState.meaningId, params.meaningId),
		columns: {
			nextReviewAt: true,
			intervalDays: true,
			easeFactor: true,
			reps: true,
			lapses: true,
		},
	});
	const next = scheduleNextReview(
		current ?? initialReviewSchedule(),
		isPositiveResult(params.result),
		reviewedAt,
	);

	const [state] = await tx
		.insert(reviewState)
		.values({ meaningId: params.meaningId, ...next })
		.onConflictDoUpdate({
			target: reviewState.meaningId,
			set: { ...next, updatedAt: reviewedAt },
		})
		.returning();

	// 既存の word.lastReviewedAt も更新しておく
	await tx
		.update(word)
		.set({ lastReviewedAt: reviewedAt })
		.where(eq(word.id, params.wordId));

	return state;
};

// 意味が入力済み（空文字・空白のみでない）の行に限定する条件。
// 空欄の意味はクイズにもカードにも出題されないため、学習状態の集計対象から除外する。
// SQLite の1引数 trim() は半角スペースしか削らないため、タブ・改行・復帰も
// 明示して渡す（JS 側の String.prototype.trim() と判定を揃えるため）。
export const answerableMeaning =
	sql`trim(${wordMeaning.meaning}, ' ' || char(9) || char(10) || char(13)) <> ''`;

// 単語の isMastered を配下 meaning の isRemembered から再計算し、word に反映する。
// ルールは「入力済みの meaning が1件以上あり、全て isRemembered=true」→ true、それ以外 → false
// （word-schema.ts のコメントに書かれた既存の導出ルール）。
// 空欄の意味は出題されない＝ユーザーが覚えたか判定しようがないため、母数に含めない
// （含めると、出題されない行のせいで永久に習得済みにならない）。
// クイズの回答記録・カードのスワイプ記録が共有するため study 側に置く。
// 全行取得ではなく件数集計で判定する。呼び出し元のトランザクション内で使う。
export const recalcMasteredInTx = async (tx: Tx, wordId: string) => {
	const [{ total, unrememberedCount }] = await tx
		.select({
			total: count(),
			unrememberedCount: count(
				sql`CASE WHEN ${wordMeaning.isRemembered} = false THEN 1 END`,
			),
		})
		.from(wordMeaning)
		.where(and(eq(wordMeaning.wordId, wordId), answerableMeaning));

	const isMastered = total > 0 && unrememberedCount === 0;

	await tx.update(word).set({ isMastered }).where(eq(word.id, wordId));

	return isMastered;
};

// レビュー結果を記録する。saveReviewInTx を1トランザクションで包むだけ。
export const saveReview = async (
	db: Db,
	params: {
		logId: string;
		wordId: string;
		meaningId: string;
		mode: ReviewMode;
		result: ReviewResult;
		reviewedAt?: Date;
	},
) => {
	return db.transaction((tx) => saveReviewInTx(tx, params));
};

// ---------------------------------------------------------------------------
// ベクトル埋め込み（Turso Vector）。クイズのディストラクタ近傍検索に使う。
// 値は vector32() / 検索は vector_distance_cos() で扱う。
// ---------------------------------------------------------------------------

// ベクトルが有限な数値の非空配列であることを検証する（SQL実行前のガード）。
const assertFiniteVector = (v: number[]) => {
	if (v.length === 0 || v.some((n) => !Number.isFinite(n))) {
		throw new Error("vector must contain finite numeric values");
	}
};

// 単語の埋め込みベクトルを upsert する。
export const upsertWordEmbedding = async (
	db: Db,
	wordId: string,
	vector: number[],
	model: string,
) => {
	assertFiniteVector(vector);
	const vectorJson = JSON.stringify(vector);
	await db
		.insert(wordEmbedding)
		.values({
			wordId,
			embedding: sql`vector32(${vectorJson})`,
			model,
		})
		.onConflictDoUpdate({
			target: wordEmbedding.wordId,
			set: {
				embedding: sql`vector32(${vectorJson})`,
				model,
				updatedAt: new Date(),
			},
		});
};

// クエリベクトルに近い単語IDを近い順に返す（コサイン距離の昇順）。
// userId / wordSetId スコープで絞り、excludeWordId を除外できる。
export const findNearestWordIds = async (
	db: Db,
	userId: string,
	wordSetId: string,
	queryVector: number[],
	k: number,
	excludeWordId?: string,
): Promise<Array<{ wordId: string; distance: number }>> => {
	if (!Number.isInteger(k) || k < 1) {
		throw new Error("k must be a positive integer");
	}
	assertFiniteVector(queryVector);
	const queryJson = JSON.stringify(queryVector);
	const distance = sql<number>`vector_distance_cos(${wordEmbedding.embedding}, vector32(${queryJson}))`;

	const conditions = [
		eq(word.userId, userId),
		eq(word.wordSetId, wordSetId),
	];
	if (excludeWordId) {
		conditions.push(ne(wordEmbedding.wordId, excludeWordId));
	}

	return db
		.select({ wordId: wordEmbedding.wordId, distance })
		.from(wordEmbedding)
		.innerJoin(word, eq(word.id, wordEmbedding.wordId))
		.where(and(...conditions))
		.orderBy(asc(distance))
		.limit(k);
};
