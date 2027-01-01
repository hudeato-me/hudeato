import { z } from "zod";
import { WordMeaningDetailSchema } from "./meaning";

export const UserSchema = z.object({
	id: z.string(),
	name: z.string(),
	email: z.string().email(),
});

export type User = z.infer<typeof UserSchema>;

// ---------------------------------------------------------------------------
// 学習系（クイズ/カード/間隔反復）の共有スキーマ
// api / web / mobile はこのZodを単一の正として共有する。
// ---------------------------------------------------------------------------

// レビューのモード（クイズ / 単語帳）
export const ReviewModeSchema = z.enum(["quiz", "flashcard"]);
export type ReviewMode = z.infer<typeof ReviewModeSchema>;

// レビュー結果。quiz は correct/wrong、flashcard は known/unknown を使う。
export const ReviewResultSchema = z.enum([
	"correct",
	"wrong",
	"known",
	"unknown",
]);
export type ReviewResult = z.infer<typeof ReviewResultSchema>;

// 出題対象の抽出範囲。all=全ての言葉 / unmastered=未習得の言葉
export const StudyScopeSchema = z.enum(["all", "unmastered"]);
export type StudyScope = z.infer<typeof StudyScopeSchema>;

// GET /study/:setId/targets のクエリ
export const StudyTargetsQuerySchema = z.object({
	scope: StudyScopeSchema.default("all"),
});
export type StudyTargetsQuery = z.infer<typeof StudyTargetsQuerySchema>;

// GET /study/:setId/targets のレスポンス
export const StudyTargetsResponseSchema = z.object({
	scope: StudyScopeSchema,
	wordIds: z.array(z.string()),
	count: z.number().int().nonnegative(),
});
export type StudyTargetsResponse = z.infer<typeof StudyTargetsResponseSchema>;

// GET /study/:setId/summary のレスポンス。学習を始める画面が、
// 今日取り組める言葉と、4択を作れるだけの言葉があるかを知るために使う。
// 数はいずれも意味のある言葉（クイズや単語帳に出せる言葉）を言葉単位で数える。
export const StudySummaryResponseSchema = z.object({
	totalWords: z.number().int().nonnegative(),
	// まだ覚えていない言葉
	unmasteredWords: z.number().int().nonnegative(),
	// 次回出題日が来ている言葉
	dueWords: z.number().int().nonnegative(),
	// 一度も解いていない言葉
	newWords: z.number().int().nonnegative(),
	// クイズが次に出す順の先頭。期日の言葉があればそれだけ、無ければまだ解いていない言葉だけ、
	// どちらも無ければ先の言葉
	nextWords: z.array(z.object({ id: z.string(), text: z.string() })),
});
export type StudySummaryResponse = z.infer<typeof StudySummaryResponseSchema>;

// POST /study/:setId/review のリクエスト
// 間隔反復は意味(meaning)単位で記録するため meaningId は必須。
// mode と result の組み合わせも検証する（quiz→correct/wrong, flashcard→known/unknown）。
export const StudyReviewRequestSchema = z
	.object({
		wordId: z.string().min(1),
		meaningId: z.string().min(1),
		mode: ReviewModeSchema,
		result: ReviewResultSchema,
	})
	.superRefine(({ mode, result }, ctx) => {
		const validPair =
			(mode === "quiz" && (result === "correct" || result === "wrong")) ||
			(mode === "flashcard" &&
				(result === "known" || result === "unknown"));
		if (!validPair) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				path: ["result"],
				message: "result is not valid for the selected review mode",
			});
		}
	});
export type StudyReviewRequest = z.infer<typeof StudyReviewRequestSchema>;

// review_state の公開表現（レビュー後の最新状態）。meaning 単位。
export const ReviewStateSchema = z.object({
	meaningId: z.string(),
	intervalDays: z.number().int().nonnegative(),
	easeFactor: z.number(),
	nextReviewAt: z.number().nullable(),
});
export type ReviewState = z.infer<typeof ReviewStateSchema>;

// POST /study/:setId/review のレスポンス
export const StudyReviewResponseSchema = z.object({
	success: z.boolean(),
	reviewState: ReviewStateSchema,
});
export type StudyReviewResponse = z.infer<typeof StudyReviewResponseSchema>;

// ---------------------------------------------------------------------------
// クイズ(P2)の共有スキーマ
// クイズは meaning 単位で出題する（review が meaning 単位のため）。
// 正誤判定はクライアント側で行うため、レスポンスに correctIndex を含める。
// ---------------------------------------------------------------------------

// 出題方向。wordToMeaning=問題文が単語・選択肢が意味 / meaningToWord=問題文が意味・選択肢が単語
export const QuizDirectionSchema = z.enum(["wordToMeaning", "meaningToWord"]);
export type QuizDirection = z.infer<typeof QuizDirectionSchema>;

// 出題範囲。all=セット内全ての意味 / unanswered=未習得(word_meaning.isRemembered=false)の意味のみ
export const QuizScopeSchema = z.enum(["all", "unanswered"]);
export type QuizScope = z.infer<typeof QuizScopeSchema>;

// GET /quiz/:setId のクエリ（エンドポイント自体は P2-3）
export const QuizQuerySchema = z.object({
	scope: QuizScopeSchema.default("all"),
	direction: QuizDirectionSchema.default("wordToMeaning"),
	count: z.coerce.number().int().min(1).max(20).default(10),
});
export type QuizQuery = z.infer<typeof QuizQuerySchema>;

// 選択肢がどの言葉の意味か。答え合わせで「その意味は何の言葉か」を見せ、その場で直せるようにする。
export const QuizChoiceOriginSchema = z.object({
	wordId: z.string(),
	meaningId: z.string(),
	// 選択肢の反対側（選択肢が意味なら言葉、選択肢が言葉なら意味）
	counterpart: z.string(),
});
export type QuizChoiceOrigin = z.infer<typeof QuizChoiceOriginSchema>;

// クイズの1問。正誤判定はクライアント側で行うため correctIndex を送出する。
export const QuizQuestionSchema = z.object({
	wordId: z.string(),
	meaningId: z.string(),
	prompt: z.string().min(1),
	choices: z.array(z.string()).length(4),
	correctIndex: z.number().int().min(0).max(3),
	// choices と同じ並び
	choiceOrigins: z.array(QuizChoiceOriginSchema).length(4),
});
export type QuizQuestion = z.infer<typeof QuizQuestionSchema>;

// GET /quiz/:setId のレスポンス
export const QuizResponseSchema = z.object({
	scope: QuizScopeSchema,
	direction: QuizDirectionSchema,
	questions: z.array(QuizQuestionSchema),
});
export type QuizResponse = z.infer<typeof QuizResponseSchema>;

// 学習の記録1件ごとにクライアントが作る ID（冪等キー）。応答が届かず送り直しても、
// 同じ人の同じ ID は記録を増やさず、最初の応答を返す。別の記録に使い回すと 409。
export const ClientRecordIdSchema = z.string().uuid();
export type ClientRecordId = z.infer<typeof ClientRecordIdSchema>;

// POST /quiz/:setId/answer のリクエスト。正誤判定はクライアント側で行い、結果だけを記録する。
// clientReviewId は回答1回ごとの ID。
export const QuizAnswerRequestSchema = z.object({
	wordId: z.string().min(1),
	meaningId: z.string().min(1),
	correct: z.boolean(),
	clientReviewId: ClientRecordIdSchema.optional(),
});
export type QuizAnswerRequest = z.infer<typeof QuizAnswerRequestSchema>;

// レスポンス: review_state に加え、更新後の isRemembered / isMastered を返す（Web の表示更新用）。
export const QuizAnswerResponseSchema = z.object({
	success: z.boolean(),
	reviewState: ReviewStateSchema,
	isRemembered: z.boolean(),
	isMastered: z.boolean(),
});
export type QuizAnswerResponse = z.infer<typeof QuizAnswerResponseSchema>;

// GET /quiz/:setId/:wordId/explain のレスポンス（結果一覧からの解説表示用）。
export const QuizExplainMeaningSchema = WordMeaningDetailSchema;
export type QuizExplainMeaning = z.infer<typeof QuizExplainMeaningSchema>;

export const QuizExplainResponseSchema = z.object({
	wordId: z.string(),
	text: z.string(),
	locationLabel: z.string().nullable(),
	imageKey: z.string().nullable(),
	meanings: z.array(QuizExplainMeaningSchema),
});
export type QuizExplainResponse = z.infer<typeof QuizExplainResponseSchema>;

// ---------------------------------------------------------------------------
// クイズセッション履歴(P2)の共有スキーマ
// 結果画面のセッション(正解数・各問の回答内容)をサーバーに保存し、開始画面の履歴一覧・
// 過去の結果画面の再表示に使う。review_log(学習記録)とは役割が別で、
// こちらは表示用にテキストをデノーマライズしたスナップショットを保持する。
// ---------------------------------------------------------------------------

// クイズの制限時間（秒）。開始画面で 10/20/30 から選ぶ。
export const QuizTimeLimitSchema = z.union([z.literal(10), z.literal(20), z.literal(30)]);
export type QuizTimeLimit = z.infer<typeof QuizTimeLimitSchema>;

// セッション内の1問分の表示用スナップショット。
// selectedText が null は未回答(時間切れ、または「わからない」)を表し、
// そのどちらかは skipped で区別する(skipped=true なら「わからない」)。
// skipped は後から追加したフィールドのため optional。
// 既存セッションの itemsJson(未設定)も読み込めるようにしている。
export const QuizSessionItemSchema = z.object({
	wordId: z.string(),
	meaningId: z.string(),
	prompt: z.string(),
	selectedText: z.string().nullable(),
	correctText: z.string(),
	correct: z.boolean(),
	skipped: z.boolean().optional(),
});
export type QuizSessionItem = z.infer<typeof QuizSessionItemSchema>;

// POST /quiz/:setId/sessions のリクエスト。correctCount/totalCountはサーバー側でitemsから算出する。
export const QuizSessionCreateRequestSchema = z.object({
	scope: QuizScopeSchema,
	direction: QuizDirectionSchema,
	timeLimitSeconds: QuizTimeLimitSchema,
	items: z.array(QuizSessionItemSchema).min(1).max(20),
	// 挑戦1回ごとの ID
	clientSessionId: ClientRecordIdSchema.optional(),
});
export type QuizSessionCreateRequest = z.infer<typeof QuizSessionCreateRequestSchema>;

// 履歴一覧の1件(itemsは含めない軽量サマリ)
export const QuizSessionSummarySchema = z.object({
	id: z.string(),
	scope: QuizScopeSchema,
	direction: QuizDirectionSchema,
	timeLimitSeconds: z.number().int(),
	correctCount: z.number().int().nonnegative(),
	totalCount: z.number().int().positive(),
	createdAt: z.number(), // epoch ms
});
export type QuizSessionSummary = z.infer<typeof QuizSessionSummarySchema>;

// GET /quiz/:setId/sessions/:sessionId のレスポンス(過去の結果画面の再表示用)
export const QuizSessionDetailSchema = QuizSessionSummarySchema.extend({
	items: z.array(QuizSessionItemSchema),
});
export type QuizSessionDetail = z.infer<typeof QuizSessionDetailSchema>;

// ---------------------------------------------------------------------------
// フラッシュカード(P3)の共有スキーマ
// カードは「単語1枚」。表=単語（＋発音記号・品詞）、裏=その単語の全ての意味を並べる。
// 評価は単語単位で、known/unknown を配下の全 meaning に一括適用する
// （review_log は meaning 単位で残すため、サーバー側で展開する）。
// 出題範囲は P0 の StudyScopeSchema(all|unmastered) をそのまま使う。
// ---------------------------------------------------------------------------

// 単語帳はセットの言葉を全部めくる。ただし中身（意味・例文など）を一度に全部返すと
// 大きなセットで応答が重くなるため、最初に「出題順の単語IDの並び」だけを全部返し、
// 中身はこの枚数ずつ取りに行く。
export const CARD_PAGE_SIZE = 100;

// GET /cards/:setId のクエリ
export const CardsQuerySchema = z.object({
	scope: StudyScopeSchema.default("all"),
	// 最初の応答に中身まで含める枚数（先頭から）。
	limit: z.coerce
		.number()
		.int()
		.min(1)
		.max(CARD_PAGE_SIZE)
		.default(CARD_PAGE_SIZE),
});
export type CardsQuery = z.infer<typeof CardsQuerySchema>;

// カード1枚（＝単語1件）。表・裏の表示に必要な情報を1往復で全て含める
// （裏返した瞬間に追加フェッチが走らないようにするため）。
export const CardSchema = z.object({
	wordId: z.string(),
	text: z.string().min(1),
	locationLabel: z.string().nullable(),
	imageKey: z.string().nullable(),
	isMastered: z.boolean(),
	meanings: z.array(WordMeaningDetailSchema).min(1),
});
export type Card = z.infer<typeof CardSchema>;

// GET /cards/:setId のレスポンス。
// wordIds はデッキ全体の出題順（取得した時点で固定）。cards はその先頭 limit 枚ぶんの中身。
// 続きの中身は POST /cards/:setId/batch で wordIds の順に取る。
export const CardsResponseSchema = z.object({
	scope: StudyScopeSchema,
	wordIds: z.array(z.string()),
	cards: z.array(CardSchema),
});
export type CardsResponse = z.infer<typeof CardsResponseSchema>;

// POST /cards/:setId/batch のリクエスト。指定した単語IDのカードの中身を返す。
export const CardsBatchRequestSchema = z.object({
	wordIds: z.array(z.string().min(1)).min(1).max(CARD_PAGE_SIZE),
});
export type CardsBatchRequest = z.infer<typeof CardsBatchRequestSchema>;

// レスポンス: 指定した順のカード。カードとして成立しない・見つからない単語は含まれない。
export const CardsBatchResponseSchema = z.object({
	cards: z.array(CardSchema),
});
export type CardsBatchResponse = z.infer<typeof CardsBatchResponseSchema>;

// POST /cards/:setId/swipe のリクエスト。
// remembered=true(右スワイプ:知っている) / false(左スワイプ:まだ知らない)。
// clientReviewId はスワイプ1回ごとの ID。
export const CardSwipeRequestSchema = z.object({
	wordId: z.string().min(1),
	remembered: z.boolean(),
	clientReviewId: ClientRecordIdSchema.optional(),
});
export type CardSwipeRequest = z.infer<typeof CardSwipeRequestSchema>;

// レスポンス: 更新後の isRemembered（全 meaning 共通）と isMastered を返す（Web の表示更新用）。
export const CardSwipeResponseSchema = z.object({
	success: z.boolean(),
	isRemembered: z.boolean(),
	isMastered: z.boolean(),
	// このスワイプで残したレビュー記録。取り消すときにそのまま送る。
	reviewLogIds: z.array(z.string()),
});
export type CardSwipeResponse = z.infer<typeof CardSwipeResponseSchema>;

// POST /cards/:setId/undo のリクエスト。スワイプ1回分の reviewLogIds を送る
// （記録は意味ごとに残るため、件数は意味の上限まで）。
// 後から別のレビューが記録されている場合は 409。
export const CardUndoRequestSchema = z.object({
	reviewLogIds: z.array(z.string().min(1)).min(1).max(5),
});
export type CardUndoRequest = z.infer<typeof CardUndoRequestSchema>;

// レスポンス: 取り消した単語と、戻した後の isMastered
export const CardUndoResponseSchema = z.object({
	success: z.boolean(),
	wordId: z.string(),
	isMastered: z.boolean(),
});
export type CardUndoResponse = z.infer<typeof CardUndoResponseSchema>;

export * from "./auth";
export * from "./billing";
export * from "./completion";
export * from "./limits";
export * from "./meaning";
export * from "./word-set";
export * from "./words";

// 発音(TTS)で一度に読み上げられる文字数。これより長い意味は、呼び出し側で先頭だけを渡す
export const TTS_TEXT_MAX_LENGTH = 200;
