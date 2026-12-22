import { and, asc, count, desc, eq, inArray, like, sql } from "drizzle-orm";
import { wordMeaning, wordSet } from "../../db";
import { word } from "../../db";

import { Db } from "../../types/words-route-type";
import { recalcMasteredInTx } from "../study/repository";

// SQLクエリの関数を定義

// セット内の単語を取得（Recent Wordsと一覧リスト用・ページネーション未実装）
export const findWordsBySet = async (
	db: Db,
	userId: string,
	wordSetId: string,
	options?: { limit?: number; offset?: number },
) => {
	return db.query.word.findMany({
		where: and(eq(word.userId, userId), eq(word.wordSetId, wordSetId)),
		orderBy: [desc(word.createdAt)],
		...(options?.limit ? { limit: options.limit } : {}),
		...(options?.offset ? { offset: options.offset } : {}),
		columns: {
			id: true,
			text: true,
			isMastered: true,
			completionStatus: true,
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
	const searchQuery = `%${query}%`;

	return db.query.word.findMany({
		where: and(
			eq(word.userId, userId),
			eq(word.wordSetId, wordSetId),
			like(word.text, searchQuery),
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
