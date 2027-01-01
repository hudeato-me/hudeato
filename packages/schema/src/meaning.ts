import { z } from "zod";

// ---------------------------------------------------------------------------
// 意味1件の形（AIが生成するもの / 保存済みのもの）
// api / web / mobile はこのZodを単一の正として共有する。
// ---------------------------------------------------------------------------

// AIが生成する1つの意味。word_meaning の各slotに対応する。
// meaning のみ必須。他は不明なら null（構造化出力のスキーマでも nullable）。
// source(出典) はユーザー由来のため AI 生成対象に含めない。
export const GeneratedMeaningSchema = z.object({
	meaning: z.string().min(1),
	partOfSpeech: z.string().nullish(),
	phonetic: z.string().nullish(),
	example: z.string().nullish(),
	collocation: z.string().nullish(),
	synonym: z.string().nullish(),
	etymology: z.string().nullish(),
});
export type GeneratedMeaning = z.infer<typeof GeneratedMeaningSchema>;

// 生成途中の意味。どの項目もまだ届いていないことがある。
export const PartialGeneratedMeaningSchema = GeneratedMeaningSchema.extend({
	meaning: z.string().nullable(),
}).partial();
export type PartialGeneratedMeaning = z.infer<
	typeof PartialGeneratedMeaningSchema
>;

// AI補完で埋めうるフィールド（source=出典 はユーザー由来のため対象外）。
export const CompletableFieldSchema = z.enum([
	"meaning",
	"partOfSpeech",
	"phonetic",
	"example",
	"collocation",
	"synonym",
	"etymology",
]);
export type CompletableField = z.infer<typeof CompletableFieldSchema>;
export const COMPLETABLE_FIELDS = CompletableFieldSchema.options;

// 表示用の意味1件（word_meaning の全項目 + 習得状態）。
// クイズの解説シート・フラッシュカードの裏面・補完の完了通知が同じ形を共有する。
export const WordMeaningDetailSchema = z.object({
	id: z.string(),
	slot: z.number().int(),
	meaning: z.string(),
	partOfSpeech: z.string().nullable(),
	phonetic: z.string().nullable(),
	example: z.string().nullable(),
	collocation: z.string().nullable(),
	synonym: z.string().nullable(),
	etymology: z.string().nullable(),
	source: z.string().nullable(),
	isRemembered: z.boolean(),
});
export type WordMeaningDetail = z.infer<typeof WordMeaningDetailSchema>;
