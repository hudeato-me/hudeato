import { z } from "zod";
import {
	COMPLETION_PROMPT_MAX_LENGTH,
	CompletionStatusSchema,
} from "./completion";
import { GeneratedMeaningSchema } from "./meaning";

// ---------------------------------------------------------------------------
// 言葉の登録・更新・一覧の共有スキーマ
// api / web / mobile / 拡張機能はこのZodを単一の正とする。
// ---------------------------------------------------------------------------

// 言葉そのものと検索語の長さの上限。AI への入力と共有キャッシュのキーになるため抑える。
export const WORD_TEXT_MAX_LENGTH = 200;

// 登録・更新で送る意味1件。
// AI補完ON時は空欄を許容するため meaning は空文字も可（既定は空文字）。
// id は意味そのものを指す識別子で、クライアントが意味を作るときに発行する。
// 学習記録は id にぶら下がるため、並び順の slot ではなく id で同じ意味かどうかを判断する。
export const WordMeaningInputSchema = z.object({
	id: z.string().min(1).max(64).optional(),
	meaning: z.string().optional().default(""),
	partOfSpeech: z.string().nullable().optional(),
	phonetic: z.string().nullable().optional(),
	example: z.string().nullable().optional(),
	collocation: z.string().nullable().optional(),
	synonym: z.string().nullable().optional(),
	etymology: z.string().nullable().optional(),
	source: z.string().nullable().optional(),
	slot: z.number().int().min(1).max(5),
});
export type WordMeaningInput = z.input<typeof WordMeaningInputSchema>;

// POST /sets/:setId/words と PUT /sets/:setId/words/:wordId のリクエスト。
// autoComplete=true のときは空欄補完を行うため meanings が空/空欄でも許容する。
// autoComplete=false（既定, PUT編集など）では意味を必須にする。
export const WordMutationRequestSchema = z
	.object({
		text: z.string().min(1).max(WORD_TEXT_MAX_LENGTH),
		locationLabel: z.string().nullable().optional(),
		imageKey: z.string().nullable().optional(),
		meanings: z.array(WordMeaningInputSchema),
		autoComplete: z.boolean().optional().default(false),
		completionPrompt: z
			.string()
			.max(COMPLETION_PROMPT_MAX_LENGTH)
			.nullable()
			.optional(),
	})
	.superRefine((val, ctx) => {
		const ids = val.meanings.flatMap((m) => (m.id ? [m.id] : []));
		if (
			new Set(ids).size !== ids.length ||
			new Set(val.meanings.map((m) => m.slot)).size !== val.meanings.length
		) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				path: ["meanings"],
				message: "meanings must have unique id and slot",
			});
			return;
		}
		if (val.autoComplete) return;
		if (val.meanings.length === 0) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				path: ["meanings"],
				message: "meanings must have at least one item",
			});
			return;
		}
		val.meanings.forEach((m, i) => {
			if (!m.meaning.trim()) {
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					path: ["meanings", i, "meaning"],
					message: "meaning is required",
				});
			}
		});
	});
export type WordMutationRequest = z.input<typeof WordMutationRequestSchema>;

// GET /sets/:setId/words/lookup のクエリ（入力中の重複確認と候補の先読み）
export const WordLookupQuerySchema = z.object({
	text: z.string().min(1).max(WORD_TEXT_MAX_LENGTH),
});
export type WordLookupQuery = z.infer<typeof WordLookupQuerySchema>;

export const WordLookupResponseSchema = z.object({
	// セット内に同じ言葉があればその言葉
	existing: z.object({ id: z.string(), text: z.string() }).nullable(),
	// 生成済みの候補（共有キャッシュにあるときだけ）
	suggestion: z.array(GeneratedMeaningSchema).nullable(),
});
export type WordLookupResponse = z.infer<typeof WordLookupResponseSchema>;

export const WORD_LIST_PAGE_SIZE = 50;
export const WORD_LIST_MAX_PAGE_SIZE = 100;

export const WordListFilterSchema = z.enum(["all", "mastered", "unmastered"]);
export type WordListFilter = z.infer<typeof WordListFilterSchema>;

// GET /sets/:setId/words のクエリ。新しい順に返す。
export const WordListQuerySchema = z.object({
	// 前の応答の nextCursor。中身はサーバーだけが解釈する。
	cursor: z.string().min(1).optional(),
	limit: z.coerce
		.number()
		.int()
		.min(1)
		.max(WORD_LIST_MAX_PAGE_SIZE)
		.default(WORD_LIST_PAGE_SIZE),
	q: z.string().max(WORD_TEXT_MAX_LENGTH).optional(),
	filter: WordListFilterSchema.default("all"),
});
export type WordListQuery = z.infer<typeof WordListQuerySchema>;

// 一覧の1件
export const WordListItemSchema = z.object({
	id: z.string(),
	text: z.string(),
	isMastered: z.boolean(),
	completionStatus: CompletionStatusSchema,
	// ISO 8601
	createdAt: z.string(),
	updatedAt: z.string(),
	meanings: z.array(
		z.object({
			meaning: z.string(),
			partOfSpeech: z.string().nullable(),
		}),
	),
});
export type WordListItem = z.infer<typeof WordListItemSchema>;

export const WordListResponseSchema = z.object({
	items: z.array(WordListItemSchema),
	// 続きが無ければ null
	nextCursor: z.string().nullable(),
});
export type WordListResponse = z.infer<typeof WordListResponseSchema>;

// GET /sets/:setId/words/texts で返す件数の上限（新しい順）
export const WORD_TEXTS_MAX = 1000;

// 言葉そのものだけを並べて見せる画面向けの軽い一覧
export const WordTextsResponseSchema = z.object({
	items: z.array(
		z.object({
			id: z.string(),
			text: z.string(),
			isMastered: z.boolean(),
		}),
	),
});
export type WordTextsResponse = z.infer<typeof WordTextsResponseSchema>;
