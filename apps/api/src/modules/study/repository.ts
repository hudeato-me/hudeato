import { and, asc, count, countDistinct, eq, lte, ne, sql } from "drizzle-orm";
import type { ReviewMode, ReviewResult, StudyScope } from "@hudeato/schema";
import {
	LEGACY_EMPTY_MEANING,
	reviewLog,
	reviewState,
	word,
	wordEmbedding,
	wordMeaning,
} from "../../db";
import { Db } from "../../types/words-route-type";
import { initialReviewSchedule, scheduleNextReview } from "./spaced-repetition";

// 学習(クイズ/カード)が共用する出題対象・レビュー記録のSQLクエリを定義する。

// ---------------------------------------------------------------------------
// 出題順（間隔反復）。クイズ・カード・出題対象の取得が同じ規則を共有する。
// 順番はテーブルに持たず、review_state の値から出題のたびに計算する。
//   1. 次回出題日が来ている意味 … 次回出題日が早い順
//   2. まだ一度も解いていない意味（次回出題日が無い）… 言葉の登録順
//   3. 次回出題日がまだ先の意味 … 次回出題日が早い順
//   4. 直近に「覚えていた」と答えた、まだ先の意味 … 次回出題日が早い順で、いちばん後ろ
// 1 を先頭にするのは、画面に出す「復習の日を迎えた言葉」の数と中身をそろえるため。
// 4 を分けるのは、覚えたての意味は正解しても次回出題日が翌日と近く、
// そのままだと同じ日の次の回でもまた先に出てしまうため。
// 忘れた意味は remembered_at が null なので 3 に残り、同じ日にもう一度出る。
// ---------------------------------------------------------------------------

// 「直近に覚えていた」とみなす時間。日付の境目ではなく経過時間で判定する
// （サーバーは利用者のタイムゾーンを知らないため）。
export const RECENTLY_REMEMBERED_MS = 12 * 60 * 60 * 1000;

// 上の 1〜4 の段を分けるための下駄。ミリ秒の時刻（13桁）より十分大きい値にする。
// バインド値にすると実数として扱われうるので、整数のまま SQL に埋め込む。
const PRIORITY_TIER = sql.raw("10000000000000000");

// 意味1件の出題優先度（小さいほど先に出す）。
// word と review_state を結合したクエリの中で使う（review_state は LEFT JOIN）。
// 意味を持たない言葉（word_meaning も LEFT JOIN の場合）は 2 の段に入る。
export const studyPriority = (now: Date) => {
	const recentlyRememberedSince = now.getTime() - RECENTLY_REMEMBERED_MS;
	return sql<number>`CASE
		WHEN ${reviewState.nextReviewAt} IS NULL THEN ${PRIORITY_TIER} + ${word.createdAt}
		WHEN ${reviewState.nextReviewAt} <= ${now.getTime()} THEN ${reviewState.nextReviewAt}
		WHEN ${reviewState.rememberedAt} >= ${recentlyRememberedSince}
			THEN 3 * ${PRIORITY_TIER} + ${reviewState.nextReviewAt}
		ELSE 2 * ${PRIORITY_TIER} + ${reviewState.nextReviewAt}
	END`;
};

// 意味が入力済み（空文字・空白のみでない）の行に限定する条件。
// 空欄の意味はクイズにもカードにも出題されないため、学習状態の集計対象から除外する。
// SQLite の1引数 trim() は半角スペースしか削らないため、タブ・改行・復帰も
// 明示して渡す（JS 側の String.prototype.trim() と判定を揃えるため）。
export const answerableMeaning =
	sql`trim(${wordMeaning.meaning}, ' ' || char(9) || char(10) || char(13)) NOT IN ('', ${sql.raw(`'${LEGACY_EMPTY_MEANING}'`)})`;

// 出題対象の単語ID群を抽出する。
// scope=all       … セット内の全ての言葉
// scope=unmastered … 未習得(isMastered=false)の言葉のみ
// userId スコープで必ず絞り、出題順（上記）で返す。
// 言葉の順位は、配下の意味のうち最も優先度が高いもので決める
// （＝言葉の次回出題日は、配下の意味の次回出題日のうち最も早い日）。
// 意味を持たない言葉も対象に含める（未着手として登録順に並ぶ）。
export const findTargetWordIds = async (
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

	const rows = await db
		.select({ id: word.id })
		.from(word)
		.leftJoin(
			wordMeaning,
			and(eq(wordMeaning.wordId, word.id), answerableMeaning),
		)
		.leftJoin(reviewState, eq(reviewState.meaningId, wordMeaning.id))
		.where(and(...conditions))
		.groupBy(word.id)
		.orderBy(sql`min(${studyPriority(now)})`, asc(word.createdAt));

	return rows.map((r) => r.id);
};

// 次に出す言葉として見せる数
const SUMMARY_NEXT_WORDS = 8;

// 言葉ごとに、次回出題日が来ている意味があるか／一度も解いていないか
const isDueWord = (now: Date) =>
	sql<number>`coalesce(max(${reviewState.nextReviewAt} <= ${now.getTime()}), 0)`;
const isNewWord = sql<number>`count(${reviewState.nextReviewAt}) = 0`;

// 意味のある言葉1つにつき1行の、復習の状態。学習の画面とホームが同じ数え方を使う。
//   is_due … 次回出題日が来ている意味がある
//   is_new … 一度も解いていない
const reviewStatusByWord = (db: Db, userId: string, wordSetId: string, now: Date) =>
	db
		.select({
			id: word.id,
			isMastered: word.isMastered,
			isDue: isDueWord(now).as("is_due"),
			isNew: isNewWord.as("is_new"),
		})
		.from(word)
		.innerJoin(
			wordMeaning,
			and(eq(wordMeaning.wordId, word.id), answerableMeaning),
		)
		.leftJoin(reviewState, eq(reviewState.meaningId, wordMeaning.id))
		.where(and(eq(word.userId, userId), eq(word.wordSetId, wordSetId)))
		.groupBy(word.id)
		.as("per_word");

// セット内の、復習の日が来た言葉と、一度も解いていない言葉の数
export const countSetReview = async (
	db: Db,
	userId: string,
	wordSetId: string,
	now: Date = new Date(),
) => {
	const perWord = reviewStatusByWord(db, userId, wordSetId, now);
	const [counts] = await db
		.select({
			dueWords: sql<number>`coalesce(sum(${perWord.isDue}), 0)`,
			newWords: sql<number>`coalesce(sum(${perWord.isNew}), 0)`,
		})
		.from(perWord);
	return counts;
};

// 学習を始める画面に出す数と、次に出る言葉。意味のある言葉だけを言葉単位で数える。
export const findStudySummary = async (
	db: Db,
	userId: string,
	wordSetId: string,
	now: Date = new Date(),
) => {
	const perWord = reviewStatusByWord(db, userId, wordSetId, now);

	const [counts] = await db
		.select({
			totalWords: count(),
			unmasteredWords: sql<number>`coalesce(sum(${perWord.isMastered} = 0), 0)`,
			dueWords: sql<number>`coalesce(sum(${perWord.isDue}), 0)`,
			newWords: sql<number>`coalesce(sum(${perWord.isNew}), 0)`,
		})
		.from(perWord);

	// 並べる言葉は、画面が数として掲げる対象とそろえる
	const counted =
		counts.dueWords > 0
			? sql`${isDueWord(now)} = 1`
			: counts.newWords > 0
				? sql`${isNewWord} = 1`
				: undefined;
	const nextWords = await db
		.select({ id: word.id, text: word.text })
		.from(word)
		.innerJoin(
			wordMeaning,
			and(eq(wordMeaning.wordId, word.id), answerableMeaning),
		)
		.leftJoin(reviewState, eq(reviewState.meaningId, wordMeaning.id))
		.where(and(eq(word.userId, userId), eq(word.wordSetId, wordSetId)))
		.groupBy(word.id)
		.having(counted)
		.orderBy(sql`min(${studyPriority(now)})`, asc(word.createdAt))
		.limit(SUMMARY_NEXT_WORDS);

	return { ...counts, nextWords };
};

// 期限が来ている（次回出題日が現在時刻以前の）言葉の数を数える。
// ダッシュボードの「今日の復習」に使う。一度も解いていない言葉は含めない。
// 言葉単位で数える（意味が複数期限切れでも 1 と数える）。
export const countDueWords = async (
	db: Db,
	userId: string,
	now: Date = new Date(),
	// 指定すると、そのセットの言葉だけを数える
	wordSetId?: string,
): Promise<number> => {
	const [{ dueWords }] = await db
		.select({ dueWords: countDistinct(word.id) })
		.from(word)
		.innerJoin(wordMeaning, eq(wordMeaning.wordId, word.id))
		.innerJoin(reviewState, eq(reviewState.meaningId, wordMeaning.id))
		.where(
			and(
				eq(word.userId, userId),
				wordSetId ? eq(word.wordSetId, wordSetId) : undefined,
				answerableMeaning,
				lte(reviewState.nextReviewAt, now),
			),
		);

	return dueWords;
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
		// 取り消しで戻せるようにする記録。変更前の状態を呼び出し元が読んで渡す
		previousState?: unknown;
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
		previousState: params.previousState,
	});

	// 今の状態から次のスケジュールを計算して保存する（meaning 単位）。
	// 読んでから書くが、同じトランザクション内なので他の書き込みと混ざらない。
	const current = await tx.query.reviewState.findFirst({
		where: eq(reviewState.meaningId, params.meaningId),
		columns: {
			nextReviewAt: true,
			intervalDays: true,
			easeFactor: true,
			rememberedAt: true,
		},
	});
	const remembered = isPositiveResult(params.result);
	const next = {
		...scheduleNextReview(
			current ?? initialReviewSchedule(),
			remembered,
			reviewedAt,
		),
		// 早すぎる正解で予定が変わらなくても、正解した時刻は残す（出題順の判定に使う）
		rememberedAt: remembered ? reviewedAt : null,
	};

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
