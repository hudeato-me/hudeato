import { and, asc, count, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import type { WordListFilter } from "@hudeato/schema";
import { wordMeaning, wordSet } from "../../db";
import { word } from "../../db";

import { Db } from "../../types/words-route-type";
import { recalcMasteredInTx } from "../study/repository";

// SQLクエリの関数を定義

// LIKE のワイルドカードを文字として扱う部分一致
const containsPattern = (value: string): string =>
	`%${value.replace(/[\\%_]/g, "\\$&")}%`;

const containsText = (column: SQLiteColumn | SQL, value: string): SQL =>
	sql`${column} LIKE ${containsPattern(value)} ESCAPE '\\'`;

// 端末によって結合文字の表し方が違うので、両方の形で探す
const normalizationForms = (value: string): string[] => [
	...new Set([value.normalize("NFC"), value.normalize("NFD")]),
];

// 一覧の表示に使う列
const LIST_COLUMNS = {
	id: true,
	text: true,
	isMastered: true,
	completionStatus: true,
	createdAt: true,
	updatedAt: true,
} as const;

const LIST_MEANINGS = {
	meanings: {
		orderBy: [asc(wordMeaning.slot)],
		columns: {
			meaning: true as const,
			partOfSpeech: true as const,
		},
	},
};

// 新しい順。同じ時刻に作られた言葉は id で順序を固定する
const NEWEST_FIRST = [desc(word.createdAt), desc(word.id)];

// セット内の最近の言葉（ダッシュボード用）
export const findWordsBySet = async (
	db: Db,
	userId: string,
	wordSetId: string,
	limit: number,
) => {
	return db.query.word.findMany({
		where: and(eq(word.userId, userId), eq(word.wordSetId, wordSetId)),
		orderBy: NEWEST_FIRST,
		limit,
		columns: LIST_COLUMNS,
		with: LIST_MEANINGS,
	});
};

// ページの最後の言葉。次のページはこれより後ろから始まる
export interface WordListPosition {
	createdAtMs: number;
	id: string;
}

// セット内の一覧の1ページ。q は言葉と意味の部分一致。
export const findWordPage = async (
	db: Db,
	userId: string,
	wordSetId: string,
	{
		after,
		limit,
		q,
		filter,
	}: {
		after: WordListPosition | null;
		limit: number;
		q?: string;
		filter: WordListFilter;
	},
) => {
	const query = q?.trim();
	return db.query.word.findMany({
		where: and(
			eq(word.userId, userId),
			eq(word.wordSetId, wordSetId),
			after
				? sql`(${word.createdAt}, ${word.id}) < (${after.createdAtMs}, ${after.id})`
				: undefined,
			filter === "all"
				? undefined
				: eq(word.isMastered, filter === "mastered"),
			query
				? or(
						...normalizationForms(query).flatMap((form) => [
							containsText(word.text, form),
							// relational query は条件内の列をすべて word の列に読み替えるため、
							// 意味のテーブルは列名を直接書く
							sql`EXISTS (SELECT 1 FROM word_meaning WHERE word_meaning.word_id = ${word.id} AND ${containsText(sql.raw("word_meaning.meaning"), form)})`,
						]),
					)
				: undefined,
		),
		orderBy: NEWEST_FIRST,
		limit,
		columns: LIST_COLUMNS,
		with: LIST_MEANINGS,
	});
};

// 言葉そのものだけの軽い一覧
export const findWordTexts = async (
	db: Db,
	userId: string,
	wordSetId: string,
	limit: number,
) => {
	return db
		.select({ id: word.id, text: word.text, isMastered: word.isMastered })
		.from(word)
		.where(and(eq(word.userId, userId), eq(word.wordSetId, wordSetId)))
		.orderBy(...NEWEST_FIRST)
		.limit(limit);
};

// SQLite の lower() が変えるのは ASCII だけなので、比べる側もそろえる
const lowerAscii = (value: string): string =>
	value.replace(/[A-Z]/g, (char) => char.toLowerCase());

// セット内の同じ言葉を探す。前後の空白・Unicode の正規化形・大文字小文字は区別しない。
export const findSameWord = async (
	db: Db,
	userId: string,
	wordSetId: string,
	text: string,
) => {
	const forms = normalizationForms(text.trim()).flatMap((form) => [
		form,
		form.toLowerCase(),
		form.toUpperCase(),
		form.charAt(0).toUpperCase() + form.slice(1).toLowerCase(),
	]);
	const [found] = await db
		.select({ id: word.id, text: word.text })
		.from(word)
		.where(
			and(
				eq(word.userId, userId),
				eq(word.wordSetId, wordSetId),
				// trim() の既定は半角空白だけなので、改行や全角空白も指定する
				inArray(
					sql`lower(trim(${word.text}, ' ' || char(9, 10, 13, 160, 12288)))`,
					[...new Set(forms.map(lowerAscii))],
				),
			),
		)
		.orderBy(...NEWEST_FIRST)
		.limit(1);
	return found ?? null;
};

// ダッシュボード用に全セットのWordsとMasteredをSQLで集計
export const countData = async (db: Db, userId: string) => {
	const result = await db
		.select({
			total: count(),
			mastered: count(sql`CASE WHEN ${word.isMastered} = true THEN 1 END`),
		})
		.from(word)
		.where(eq(word.userId, userId));

	return {
		total: result[0].total,
		mastered: result[0].mastered,
	};
};

// 単語の取得（単語編集ページ用）
export const findWordById = async (db: Db, userId: string, wordSetId: string, wordId: string) => {
	return db.query.word.findFirst({
		where: and(eq(word.userId, userId), eq(word.wordSetId, wordSetId), eq(word.id, wordId)),
		columns: {
			id: true,
			wordSetId: true,
			text: true,
			locationLabel: true,
			imageKey: true,
			isMastered: true,
			completionStatus: true,
			lastReviewedAt: true,
			createdAt: true,
			updatedAt: true,
		},
		with: {
			meanings: {
				orderBy: [asc(wordMeaning.slot)],
				columns: {
					id: true,
					meaning: true,
					partOfSpeech: true,
					phonetic: true,
					example: true,
					collocation: true,
					synonym: true,
					etymology: true,
					source: true,
					slot: true,
					isRemembered: true,
					createdAt: true,
					updatedAt: true,
				},
			},
		},
	});
};

// 過去70日分の単語の作成日時を取得（Activity用）
export const getActivityTimestamps = async (db: Db, userId: string) => {
	const result = await db.query.word.findMany({
		where: and(
			eq(word.userId, userId),
			sql`${word.createdAt} >= (cast(unixepoch('now', '-70 days') * 1000 as integer))`
		),
		columns: {
			createdAt: true,
		},
	});
	return result.map((r) => r.createdAt?.getTime() ?? 0);
};

// ユーザーのwordSet一覧を取得
export const findWordSets = async (db: Db, userId: string) => {
	return db
		.select({
			id: wordSet.id,
			name: wordSet.name,
			settings: wordSet.settings,
			createdAt: wordSet.createdAt,
			updatedAt: wordSet.updatedAt,
			wordCount: count(word.id),
		})
		.from(wordSet)
		.leftJoin(word, eq(wordSet.id, word.wordSetId))
		.where(eq(wordSet.userId, userId))
		.groupBy(wordSet.id)
		.orderBy(desc(wordSet.createdAt));
};

// 単語の検索（リアルタイム検索用）
export const searchWords = async (
	db: Db,
	userId: string,
	wordSetId: string,
	query: string,
	limit: number = 10,
) => {
	return db.query.word.findMany({
		where: and(
			eq(word.userId, userId),
			eq(word.wordSetId, wordSetId),
			containsText(word.text, query),
		),
		orderBy: [desc(word.createdAt)],
		limit: limit,
		columns: {
			id: true,
			text: true,
			isMastered: true,
			createdAt: true,
			updatedAt: true,
		},
		with: {
			meanings: {
				orderBy: [asc(wordMeaning.slot)],
				columns: {
					meaning: true,
					partOfSpeech: true,
				},
			},
		},
	});
};

// WordSetの作成
export const insertWordSet = async (
	db: Db,
	userId: string,
	id: string,
	data: { name: string; presetId?: string; settings?: string },
) => {
	await db.insert(wordSet).values({ id, userId, ...data });
};

// WordSetの更新 (名前と設定)
export const updateWordSet = async (db: Db, userId: string, wordSetId: string, name: string, settings?: string | null) => {
	const values: { name: string; settings?: string | null } = { name };
	if (settings !== undefined) {
		values.settings = settings;
	}
	await db
		.update(wordSet)
		.set(values)
		.where(and(eq(wordSet.id, wordSetId), eq(wordSet.userId, userId)));
};

// WordSetの削除
export const deleteWordSetById = async (db: Db, userId: string, wordSetId: string) => {
	await db
		.delete(wordSet)
		.where(and(eq(wordSet.id, wordSetId), eq(wordSet.userId, userId)));
};

// セット内の全単語のimageKey一覧を取得（セットを削除した時用）
export const findImageKeysBySet = async (db: Db, userId: string, wordSetId: string) => {
	const rows = await db.query.word.findMany({
		where: and(eq(word.userId, userId), eq(word.wordSetId, wordSetId)),
		columns: { imageKey: true },
	});
	return rows
		.map((r) => r.imageKey)
		.filter((k): k is string => !!k);
};

// セットがそのユーザーのものか
export const hasWordSet = async (db: Db, userId: string, wordSetId: string) => {
	const row = await db.query.wordSet.findFirst({
		where: and(eq(wordSet.id, wordSetId), eq(wordSet.userId, userId)),
		columns: { id: true },
	});
	return row !== undefined;
};

// 単語の作成 (意味も同時)
export const insertWord = async (
	db: Db,
	userId: string,
	wordSetId: string,
	wordId: string,
	data: {
		text: string;
		locationLabel?: string | null;
		imageKey?: string | null;
	},
	meanings: Array<{
		id: string;
		meaning: string;
		partOfSpeech?: string | null;
		phonetic?: string | null;
		example?: string | null;
		collocation?: string | null;
		synonym?: string | null;
		etymology?: string | null;
		source?: string | null;
		slot: number;
	}>,
	// AI補完を予約する場合は 'pending' を渡す。未指定はDB既定の 'done'。
	completionStatus?: "pending" | "done" | "failed",
) => {
	await db.transaction(async (tx) => {
		await tx.insert(word).values({
			id: wordId,
			userId,
			wordSetId,
			text: data.text,
			locationLabel: data.locationLabel,
			imageKey: data.imageKey,
			...(completionStatus ? { completionStatus } : {}),
		});

		if (meanings.length > 0) {
			const meaningsWithWordId = meanings.map((m) => ({
				...m,
				wordId,
			}));
			await tx.insert(wordMeaning).values(meaningsWithWordId);
		}
	});
};

// 単語の更新 (意味の洗い替え)
export const updateWordData = async (
	db: Db,
	userId: string,
	wordSetId: string,
	wordId: string,
	data: {
		text: string;
		locationLabel?: string | null;
		imageKey?: string | null;
	},
	meanings: Array<{
		id: string;
		meaning: string;
		partOfSpeech?: string | null;
		phonetic?: string | null;
		example?: string | null;
		collocation?: string | null;
		synonym?: string | null;
		etymology?: string | null;
		source?: string | null;
		slot: number;
	}>
) => {
	return db.transaction(async (tx) => {
		// まずWordデータ更新
		const updated = await tx
			.update(word)
			.set({
				text: data.text,
				locationLabel: data.locationLabel ?? null,
				imageKey: data.imageKey ?? null,
			})
			.where(and(eq(word.id, wordId), eq(word.userId, userId), eq(word.wordSetId, wordSetId)))
			.returning({ id: word.id });

		// 自分のセットの言葉でなければ、意味には一切触れない
		// （wordId だけで意味を書き換えると、他人の言葉の意味まで変えられてしまう）。
		if (updated.length === 0) return false;

		// 意味は id で突き合わせて更新する（全削除→入れ直しにしない）。
		// word_meaning.id には review_state / review_log（間隔反復の状態と履歴）と
		// is_remembered がぶら下がっているため、ID を作り直すと、誤字を直しただけで
		// その言葉の学習記録がすべて消えてしまう。
		// slot は並び順でしかなく、途中の意味を消すと後ろが繰り上がる。slot で突き合わせると、
		// 消した意味の学習記録が次の意味に付け替わるので使わない。
		const existing = await tx
			.select({ id: wordMeaning.id, slot: wordMeaning.slot })
			.from(wordMeaning)
			.where(eq(wordMeaning.wordId, wordId));
		const incomingIds = new Set(meanings.map((m) => m.id));

		// 編集後に無くなった意味だけを消す
		const removedIds = existing
			.filter((m) => !incomingIds.has(m.id))
			.map((m) => m.id);
		if (removedIds.length > 0) {
			await tx.delete(wordMeaning).where(inArray(wordMeaning.id, removedIds));
		}

		// 残った意味: ID と is_remembered はそのまま、内容と slot だけ更新する。
		// (word_id, slot) は一意なので、移動先の slot が空いているものから順に動かす。
		const currentSlots = new Map(
			existing.filter((m) => incomingIds.has(m.id)).map((m) => [m.id, m.slot]),
		);
		let pending = meanings.filter((m) => currentSlots.has(m.id));
		while (pending.length > 0) {
			const next = pending.find(
				(m) => ![...currentSlots].some(([id, slot]) => id !== m.id && slot === m.slot),
			);
			// 互いの slot を入れ替える並べ替えは、編集画面に無いため扱わない
			if (!next) throw new Error("Swapping meaning slots is not supported");
			const { id, ...fields } = next;
			await tx
				.update(wordMeaning)
				.set(fields)
				.where(and(eq(wordMeaning.id, id), eq(wordMeaning.wordId, wordId)));
			currentSlots.set(id, next.slot);
			pending = pending.filter((m) => m !== next);
		}

		// 新しい意味を追加する。他の言葉の意味の id が渡された場合は、
		// 主キーの重複で失敗し、この編集全体が取り消される。
		const added = meanings.filter((m) => !currentSlots.has(m.id));
		if (added.length > 0) {
			await tx.insert(wordMeaning).values(added.map((m) => ({ ...m, wordId })));
		}

		// 意味が増減すると「全ての意味を覚えたか」が変わりうるので、導出し直す
		await recalcMasteredInTx(tx, wordId);
		return true;
	});
};

// 単語の削除
export const deleteWordById = async (db: Db, userId: string, wordSetId: string, wordId: string) => {
	await db
		.delete(word)
		.where(and(eq(word.id, wordId), eq(word.userId, userId), eq(word.wordSetId, wordSetId)));
};
