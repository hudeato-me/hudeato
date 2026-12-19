import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { StudyScope } from "@hudeato/schema";
import { reviewState, word, wordMeaning } from "../../db";
import { Db } from "../../types/words-route-type";
import {
	answerableMeaning,
	recalcMasteredInTx,
	saveReviewInTx,
	studyPriority,
} from "../study/repository";

// フラッシュカード(P3)のデッキ取得クエリを定義する。
// カードは単語1枚で、裏面に配下の全ての意味を並べるため、単語と意味をまとめて取得する。

// デッキ対象の単語を意味つきで取得する。
// scope=all        … セット内の全ての言葉
// scope=unmastered … 未習得(word.isMastered=false)の言葉のみ
// userId / wordSetId スコープで必ず絞り、出題順（study/repository.ts の studyPriority）で返す。
// 言葉の順位は、配下の意味のうち最も優先度が高いもので決める。意味は slot 昇順。
// 表示できる意味を1件も持たない単語はカードとして成立しないため、対象に含めない。
export const findCardDeckWords = async (
	db: Db,
	userId: string,
	wordSetId: string,
	scope: StudyScope,
	limit: number,
	now: Date = new Date(),
) => {
	const conditions = [eq(word.userId, userId), eq(word.wordSetId, wordSetId)];
	if (scope === "unmastered") {
		conditions.push(eq(word.isMastered, false));
	}

	// まず出題順で先頭 limit 件の単語IDだけを決める（全件を取得して並べ替えない）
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
		.orderBy(sql`min(${studyPriority(now)})`, asc(word.createdAt))
		.limit(limit);

	if (orderedIds.length === 0) return [];
	const deckWordIds = orderedIds.map((row) => row.id);

	const words = await db.query.word.findMany({
		where: and(eq(word.userId, userId), inArray(word.id, deckWordIds)),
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

	// IN 句の結果は順不同なので、決めた出題順に並べ直す
	const position = new Map(deckWordIds.map((id, index) => [id, index]));
	return words.sort((a, b) => position.get(a.id)! - position.get(b.id)!);
};

// ---------------------------------------------------------------------------
// スワイプ記録。
// ---------------------------------------------------------------------------

// カードのスワイプ結果を1トランザクションで記録する。
// カードは単語1枚・評価も単語単位なので、配下の meaning に同じ結果を適用する。
// ただし対象はカードに表示された意味だけ（空欄の意味は裏面に出ないため、
// ユーザーが見ていない行を「覚えた」にして習得済みへ押し上げてしまわないようにする）。
// (a) 各 meaning に review_log 追記 + review_state 更新（study.saveReviewInTx を共有）
// (b) 全 meaning の isRemembered を remembered で更新
// (c) word.isMastered を再計算（study.recalcMasteredInTx を共有）
// review_log は meaning 単位で残すため、単語の意味数だけ行が増える（P4 の入力として必要）。
// 呼び出し元で対象 word の所有確認を済ませている前提。
// 表示できる意味を1件も持たない単語（デッキに出ないはず）の場合は
// 何も記録せず isRemembered=false を返す。
export const saveCardSwipe = async (
	db: Db,
	params: { wordId: string; remembered: boolean },
) => {
	return db.transaction(async (tx) => {
		const meanings = await tx
			.select({ id: wordMeaning.id })
			.from(wordMeaning)
			.where(and(eq(wordMeaning.wordId, params.wordId), answerableMeaning))
			.orderBy(asc(wordMeaning.slot));

		if (meanings.length === 0) {
			return { isRemembered: false, isMastered: false };
		}

		for (const meaning of meanings) {
			await saveReviewInTx(tx, {
				logId: crypto.randomUUID(),
				wordId: params.wordId,
				meaningId: meaning.id,
				mode: "flashcard",
				result: params.remembered ? "known" : "unknown",
			});
		}

		await tx
			.update(wordMeaning)
			.set({ isRemembered: params.remembered })
			.where(and(eq(wordMeaning.wordId, params.wordId), answerableMeaning));

		const isMastered = await recalcMasteredInTx(tx, params.wordId);

		return { isRemembered: params.remembered, isMastered };
	});
};
