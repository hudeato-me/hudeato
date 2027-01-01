import {
	PresetVisibleFieldsSchema,
	WordSetPresetSchema,
	type WordSetPreset,
} from "@hudeato/schema";
import { Db } from "../../types/words-route-type";
import { findPublishedPresetFields, findPublishedPresets } from "./repository";

// 公開中のプリセット一覧。
// 中身は SQL で直接編集するため、書き間違えたものが混ざりうる。
// 1つの間違いで一覧全体が出なくならないよう、壊れたものだけ除いて記録する。
export const getPresets = async (db: Db): Promise<WordSetPreset[]> => {
	const rows = await findPublishedPresets(db);
	return rows.flatMap((row) => {
		const parsed = WordSetPresetSchema.safeParse(row);
		if (parsed.success) return [parsed.data];
		console.error(
			`プリセット ${row.id} の内容が正しくないため、一覧から除きました`,
			parsed.error.issues,
		);
		return [];
	});
};

// セットを作るときに使う、公開中のプリセット。無い・非公開・項目が壊れているときは null
export const getPublishedPreset = async (db: Db, presetId: string) => {
	const row = await findPublishedPresetFields(db, presetId);
	if (!row) return null;
	const visibleFields = PresetVisibleFieldsSchema.safeParse(row.visibleFields);
	if (!visibleFields.success) {
		console.error(
			`プリセット ${row.id} の項目が正しくありません`,
			visibleFields.error.issues,
		);
		return null;
	}
	return { id: row.id, visibleFields: visibleFields.data };
};
