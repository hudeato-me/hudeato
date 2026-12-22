import { z } from "zod";

// ---------------------------------------------------------------------------
// 言葉のセットの項目とプリセット
// api / web / mobile はこのZodを単一の正として共有する。
// ---------------------------------------------------------------------------

// 意味ごとに持つ項目。既定の並び順でもある。
export const WordFieldKeySchema = z.enum([
	"meaning",
	"partOfSpeech",
	"phonetic",
	"example",
	"collocation",
	"synonym",
	"etymology",
	"source",
]);
export type WordFieldKey = z.infer<typeof WordFieldKeySchema>;

// 項目の見出しと入力欄の種類。セットには保存せず、いつもキーから引く。
export const WORD_FIELDS: Record<
	WordFieldKey,
	{ label: string; type: "text" | "textarea" }
> = {
	meaning: { label: "意味", type: "textarea" },
	partOfSpeech: { label: "品詞", type: "text" },
	phonetic: { label: "発音", type: "text" },
	example: { label: "例文", type: "textarea" },
	collocation: { label: "コロケーション", type: "text" },
	synonym: { label: "類義語", type: "text" },
	etymology: { label: "語源", type: "text" },
	source: { label: "出典", type: "textarea" },
};

// セットごとの項目の設定（word_set.settings に JSON で保存する）。
// 以前のデータには label と type も入っているが、読むときに捨てる。
export const FieldSettingSchema = z.object({
	key: WordFieldKeySchema,
	visible: z.boolean(),
	order: z.number().int(),
});
export type FieldSetting = z.infer<typeof FieldSettingSchema>;

// 表示する項目のキーから、全項目の設定を作る。
// 渡した順に並べて表示し、残りは非表示で後ろに置く。
export const toFieldSettings = (
	visibleFields: readonly WordFieldKey[],
): FieldSetting[] => {
	const hiddenFields = WordFieldKeySchema.options.filter(
		(key) => !visibleFields.includes(key),
	);
	return [...visibleFields, ...hiddenFields].map((key, index) => ({
		key,
		visible: index < visibleFields.length,
		order: index + 1,
	}));
};

// すべての項目を表示する既定の設定
export const DEFAULT_FIELD_SETTINGS: readonly FieldSetting[] = toFieldSettings(
	WordFieldKeySchema.options,
);

// word_set.settings の JSON 文字列を読む。未設定や壊れた値は既定の設定にする。
export const parseFieldSettings = (
	settingsJson: string | null | undefined,
): FieldSetting[] => {
	if (!settingsJson) return [...DEFAULT_FIELD_SETTINGS];
	try {
		return z.array(FieldSettingSchema).parse(JSON.parse(settingsJson));
	} catch {
		return [...DEFAULT_FIELD_SETTINGS];
	}
};

// プリセットで表示する項目。並び順どおりに並べる。
// 「意味」はセットの設定画面でも先頭に固定しているため、必ず先頭に置く。
export const PresetVisibleFieldsSchema = z
	.array(WordFieldKeySchema)
	.refine((keys) => keys[0] === "meaning", "先頭は meaning にしてください")
	.refine(
		(keys) => new Set(keys).size === keys.length,
		"同じ項目が2回入っています",
	);

// プリセットの例の言葉。中身は、値のない項目を null で返す。
export const PresetExampleSchema = z.object({
	text: z.string().min(1),
	meaning: z.string().min(1),
	partOfSpeech: z.string().nullable(),
	phonetic: z.string().nullable(),
	example: z.string().nullable(),
	collocation: z.string().nullable(),
	synonym: z.string().nullable(),
	etymology: z.string().nullable(),
	source: z.string().nullable(),
});
export type PresetExample = z.infer<typeof PresetExampleSchema>;

export const PRESET_EXAMPLE_COUNT = 3;

export const WordSetPresetSchema = z.object({
	id: z.string().min(1),
	// カードの上に小さく出す記号（例: Aa）
	symbol: z.string().min(1),
	name: z.string().min(1),
	description: z.string(),
	visibleFields: PresetVisibleFieldsSchema,
	examples: z.array(PresetExampleSchema).length(PRESET_EXAMPLE_COUNT),
});
export type WordSetPreset = z.infer<typeof WordSetPresetSchema>;

// GET /presets のレスポンス
export const WordSetPresetsResponseSchema = z.object({
	presets: z.array(WordSetPresetSchema),
});
export type WordSetPresetsResponse = z.infer<
	typeof WordSetPresetsResponseSchema
>;

const wordSetNameSchema = z
	.string()
	.min(1, "セット名は1文字以上必要です")
	.max(100);

// POST /sets のリクエスト。presetId があれば、その項目の設定をセットにコピーする。
export const WordSetCreateRequestSchema = z.object({
	name: wordSetNameSchema,
	presetId: z.string().min(1).optional(),
});
export type WordSetCreateRequest = z.infer<typeof WordSetCreateRequestSchema>;

// PUT /sets/:setId のリクエスト
export const WordSetUpdateRequestSchema = z.object({
	name: wordSetNameSchema,
	settings: z.array(FieldSettingSchema).optional(),
});
export type WordSetUpdateRequest = z.infer<typeof WordSetUpdateRequestSchema>;
