import {
	countData,
	findWordById,
	findImageKeysBySet,
	findWordSets,
	findWordPage,
	findWordTexts,
	findSameWord,
	hasWordSet,
	findWordsBySet,
	getActivityTimestamps,
	searchWords,
	insertWordSet,
	updateWordSet as updateWordSetRepo,
	deleteWordSetById,
	insertWord,
	updateWordData,
	deleteWordById,
	type WordListPosition,
} from "./repository";
import { countDueWords, countSetReview } from "../study/repository";

import {
	WORD_TEXTS_MAX,
	toFieldSettings,
	type CompletionStatus,
	type WordListQuery,
	type WordListResponse,
} from "@hudeato/schema";
import { getPublishedPreset } from "../preset/service";
import { Db } from "../../types/words-route-type";

// サービス関数を定義

// カーソルはページの最後の言葉の位置。クライアントには中身を見せない。
const encodeCursor = ({ createdAtMs, id }: WordListPosition): string =>
	btoa(`${createdAtMs}:${id}`)
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");

// 読めないカーソルは null
export const decodeCursor = (cursor: string): WordListPosition | null => {
	try {
		const decoded = atob(cursor.replace(/-/g, "+").replace(/_/g, "/"));
		const match = /^(\d+):(.+)$/.exec(decoded);
		return match ? { createdAtMs: Number(match[1]), id: match[2] } : null;
	} catch {
		return null;
	}
};

// 単語一覧を1ページ取得
export const getWordList = async (
	db: Db,
	userId: string,
	wordSetId: string,
	{ limit, q, filter }: Omit<WordListQuery, "cursor">,
	after: WordListPosition | null,
): Promise<WordListResponse> => {
	// 続きがあるかを知るために1件多く読む
	const rows = await findWordPage(db, userId, wordSetId, {
		after,
		limit: limit + 1,
		q,
		filter,
	});
	const page = rows.slice(0, limit);
	const last = page.at(-1);
	return {
		items: page.map((row) => ({
			...row,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		})),
		nextCursor:
			rows.length > limit && last
				? encodeCursor({ createdAtMs: last.createdAt.getTime(), id: last.id })
				: null,
	};
};

// 言葉そのものだけの一覧を取得
export const getWordTexts = async (db: Db, userId: string, wordSetId: string) =>
	findWordTexts(db, userId, wordSetId, WORD_TEXTS_MAX);

// セット内の同じ言葉を取得
export const getSameWord = async (
	db: Db,
	userId: string,
	wordSetId: string,
	text: string,
) => findSameWord(db, userId, wordSetId, text);

// 単語詳細情報を取得
export const getWordById = async (
	db: Db,
	userId: string,
	wordSetId: string,
	wordId: string,
) => {
	const word = await findWordById(db, userId, wordSetId, wordId);
	if (!word) return null;

	return word;
};

// ダッシュボードの情報を取得
export const getDashboard = async (
	db: Db,
	userId: string,
	wordSetId: string,
) => {
	const [counts, dueWords, setReview, recentWords, activityTimestamps] = await Promise.all([
		countData(db, userId),
		countDueWords(db, userId),
		countSetReview(db, userId, wordSetId),
		findWordsBySet(db, userId, wordSetId, 10),
		getActivityTimestamps(db, userId),
	]);

	const summary = {
		totalWords: counts.total,
		masteredWords: counts.mastered,
		// 今日の復習: 次回出題日が来ている言葉の数（一度も解いていない言葉は含めない）
		dueWords,
		// ホームから始める学習は選択中のセットが対象なので、そのぶんも分けて返す
		dueWordsInSet: setReview.dueWords,
		// 一度も解いていない言葉は、復習の数に混ぜずに別に出す
		newWordsInSet: setReview.newWords,
		activityTimestamps,
		recentWords: recentWords.map((item) => ({
			id: item.id,
			text: item.text,
			createdAt: item.createdAt,
			updatedAt: item.updatedAt,
			// 複数の意味を,で結合して返す
			meaning: item.meanings.length > 0 ? item.meanings.map(m => m.meaning).join("、") : null,
		})),
	};
	return summary;
};

// ユーザーのwordSet一覧を取得
export const getWordSets = async (
	db: Db,
	userId: string,
) => {
	const wordSets = await findWordSets(db, userId);
	return wordSets;
};

// 単語を検索する
export const searchWordList = async (
	db: Db,
	userId: string,
	wordSetId: string,
	query: string,
	limit?: number,
) => {
	if (!query.trim()) return [];

	const results = await searchWords(db, userId, wordSetId, query, limit);
	return results;
};

// 言葉を足してよいセットか（本人のセットだけ）
export const isOwnWordSet = async (db: Db, userId: string, wordSetId: string) =>
	hasWordSet(db, userId, wordSetId);

// 単語の作成
export const createWord = async (
	db: Db,
	userId: string,
	wordSetId: string,
	data: { text: string; locationLabel?: string | null; imageKey?: string | null },
	meanings: Array<{
		id?: string;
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
	options?: { completionStatus?: CompletionStatus }
) => {
	const wordId = crypto.randomUUID();
	const meaningsWithId = meanings.map((m) => ({ ...m, id: m.id ?? crypto.randomUUID() }));
	await insertWord(db, userId, wordSetId, wordId, data, meaningsWithId, options?.completionStatus);
	return { id: wordId };
};

// 単語の更新
export const updateWord = async (
	db: Db,
	userId: string,
	wordSetId: string,
	wordId: string,
	data: { text: string; locationLabel?: string | null; imageKey?: string | null },
	meanings: Array<{
		id?: string;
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
	// id が既存の意味と一致すれば更新、一致しなければ新しい意味として追加される
	const meaningsWithId = meanings.map((m) => ({ ...m, id: m.id ?? crypto.randomUUID() }));
	// 対象の言葉が見つからなければ false
	return updateWordData(db, userId, wordSetId, wordId, data, meaningsWithId);
};

// 単語の削除
export const removeWord = async (db: Db, userId: string, wordSetId: string, wordId: string) => {
	await deleteWordById(db, userId, wordSetId, wordId);
};

// セット配下の全単語のimageKey一覧を取得
export const getImageKeysForSet = async (db: Db, userId: string, wordSetId: string) => {
	return await findImageKeysBySet(db, userId, wordSetId);
};

// WordSetの作成
// プリセットを指定したときは、その項目の設定をコピーする。
// 指定したプリセットが無い（または非公開の）ときは、作らずに null を返す。
export const createWordSet = async (
	db: Db,
	userId: string,
	{ name, presetId }: { name: string; presetId?: string },
) => {
	const id = crypto.randomUUID();
	if (presetId === undefined) {
		await insertWordSet(db, userId, id, { name });
		return { id, name };
	}

	const preset = await getPublishedPreset(db, presetId);
	if (!preset) return null;
	await insertWordSet(db, userId, id, {
		name,
		presetId,
		settings: JSON.stringify(toFieldSettings(preset.visibleFields)),
	});
	return { id, name };
};

// WordSetの更新
export const updateWordSet = async (db: Db, userId: string, wordSetId: string, name: string, settings?: string | null) => {
	await updateWordSetRepo(db, userId, wordSetId, name, settings);
};

// WordSetの削除
export const removeWordSet = async (db: Db, userId: string, wordSetId: string) => {
	await deleteWordSetById(db, userId, wordSetId);
};
