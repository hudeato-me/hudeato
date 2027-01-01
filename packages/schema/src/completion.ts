import { z } from "zod";
import {
	CompletableFieldSchema,
	GeneratedMeaningSchema,
	PartialGeneratedMeaningSchema,
	WordMeaningDetailSchema,
} from "./meaning";

// ---------------------------------------------------------------------------
// AI補完の共有スキーマ
// api / web / mobile / 拡張機能はこのZodを単一の正とする。
// ---------------------------------------------------------------------------

// 単語の補完ステータス。'pending'=補完中 / 'done'=完了 / 'failed'=失敗。
export const CompletionStatusSchema = z.enum(["pending", "done", "failed"]);
export type CompletionStatus = z.infer<typeof CompletionStatusSchema>;

// AI補完1回分の結果（単語の複数語義）。
export const WordCompletionResultSchema = z.object({
	meanings: z.array(GeneratedMeaningSchema).min(1),
});
export type WordCompletionResult = z.infer<typeof WordCompletionResultSchema>;

// 補完に添える指示の長さの上限
export const COMPLETION_PROMPT_MAX_LENGTH = 500;

// POST /sets/:setId/words/:wordId/complete のリクエスト（チャット文脈つき再補完）。
// targets を明示指定した欄だけ上書き再生成する。省略時は空欄のみ補完。
export const WordRecompleteRequestSchema = z.object({
	prompt: z.string().max(COMPLETION_PROMPT_MAX_LENGTH).nullish(),
	targets: z
		.array(
			z.object({
				slot: z.number().int().min(1).max(5),
				fields: z.array(CompletableFieldSchema).min(1),
			}),
		)
		.min(1)
		.optional(),
});
export type WordRecompleteRequest = z.infer<typeof WordRecompleteRequestSchema>;

// 補完を SSE で返すときのイベント。1イベントが `data: <JSON>` の1件。
// POST /sets/:setId/words と POST .../:wordId/complete が
// Accept: text/event-stream のときに返す。
export const CompletionStreamEventSchema = z.discriminatedUnion("type", [
	// 言葉を保存した直後（POST /words のみ）
	z.object({
		type: z.literal("created"),
		wordId: z.string(),
		completionStatus: CompletionStatusSchema,
	}),
	// 生成途中の累積スナップショット。差分ではないので、届いたもので丸ごと置き換える。
	z.object({
		type: z.literal("partial"),
		meanings: z.array(PartialGeneratedMeaningSchema),
	}),
	// 保存まで終わった
	z.object({
		type: z.literal("done"),
		meanings: z.array(WordMeaningDetailSchema),
		completionStatus: z.literal("done"),
	}),
	z.object({
		type: z.literal("error"),
		message: z.string(),
		// true ならサーバーがキューで再試行中（完了は一覧の取り直しで拾う）
		retrying: z.boolean(),
		// プランの上限で補完しなかったときだけ入る
		limit: z.literal("aiCompletions").optional(),
	}),
]);
export type CompletionStreamEvent = z.infer<typeof CompletionStreamEventSchema>;
