import { and, asc, eq } from "drizzle-orm";
import { wordSetPreset, wordSetPresetExample } from "../../db";
import { Db } from "../../types/words-route-type";

const presetColumns = {
	id: true,
	symbol: true,
	name: true,
	description: true,
	visibleFields: true,
} as const;

// 公開中のプリセットを、例の言葉ごと並び順どおりに取得
export const findPublishedPresets = async (db: Db) => {
	return db.query.wordSetPreset.findMany({
		columns: presetColumns,
		where: eq(wordSetPreset.isPublished, true),
		orderBy: [asc(wordSetPreset.sortOrder), asc(wordSetPreset.id)],
		with: {
			examples: {
				columns: { presetId: false, position: false },
				orderBy: [asc(wordSetPresetExample.position)],
			},
		},
	});
};

// 公開中のプリセットの、表示する項目だけを取得
export const findPublishedPresetFields = async (db: Db, presetId: string) => {
	return db.query.wordSetPreset.findFirst({
		columns: { id: true, visibleFields: true },
		where: and(
			eq(wordSetPreset.id, presetId),
			eq(wordSetPreset.isPublished, true),
		),
	});
};
