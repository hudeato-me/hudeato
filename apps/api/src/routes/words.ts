import { Hono, type Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { Bindings, WordsRouteVariables } from "../types";
import {
	getWordById,
	getWordList,
	getWordTexts,
	getSameWord,
	decodeCursor,
	searchWordList,
	createWord,
	isOwnWordSet,
	updateWord,
	removeWord,
} from "../modules/word/service";
import { deleteImage, isOwnObject } from "../modules/upload/service";
import {
	PlanLimitError,
	assertAiCompletionAvailable,
	assertCanCreateWord,
	createAiQuota,
} from "../modules/billing/limits";
import {
	WordListQuerySchema,
	WordLookupQuerySchema,
	WordMutationRequestSchema,
	WordRecompleteRequestSchema,
	type CompletionStatus,
	type CompletionStreamEvent,
	type WordLookupResponse,
} from "@hudeato/schema";
import {
	buildEmbeddingInput,
	generateWordEmbedding,
	hasEmptyCompletionFields,
	isContextualCompletion,
	type WordCompletionMessage,
} from "../modules/ai/completion";
import {
	findWordForCompletion,
	findWordMeaningDetails,
	markWordCompletionPending,
	skipWordCompletion,
} from "../modules/ai/repository";
import { createDetachedDeadline, runCompletionJob, type CompletionOutcome } from "../modules/ai/job";
import { createCompletionEventStream, EVENT_STREAM_HEADERS } from "../modules/ai/event-stream";
import { createMeaningGenerator } from "../modules/ai/provider";
import { readMeaningCache } from "../modules/ai/cache";
import { logError, requestIdOf } from "../lib/log";
import { handleZodError } from "../utils/error-validator";

type WordsContext = Context<{ Bindings: Bindings; Variables: WordsRouteVariables }>;

const RETRYING_MESSAGE = "AI 補完に時間がかかっています。裏側で再試行しています";
const FAILED_MESSAGE = "AI 補完に失敗しました。あとでもう一度お試しください";
const ALREADY_PENDING_MESSAGE = "この言葉はいま補完中です";
const LIMITED_MESSAGE = "今月の AI 補完の上限に達しました";

const wantsEventStream = (c: WordsContext): boolean =>
	c.req.header("accept")?.includes("text/event-stream") ?? false;

// 応答を返したあとも処理を続ける。
const runInBackground = (c: WordsContext, job: Promise<unknown>) => {
	const handled = job.catch((error) =>
		logError("background.failed", error, { requestId: requestIdOf(c.req.raw) }),
	);
	try {
		c.executionCtx.waitUntil(handled);
	} catch {
		// ExecutionContext が無い環境（テスト等）ではそのまま非同期に任せる。
		void handled;
	}
};

const completionJobDeps = (c: WordsContext) => ({
	db: c.get("db"),
	generator: createMeaningGenerator(c.env),
	cache: c.env.MEANING_CACHE,
	quota: createAiQuota({ env: c.env, db: c.get("db") }),
	queue: c.env.WORD_COMPLETION_QUEUE,
});

const billingContext = (c: WordsContext) => ({ env: c.env, db: c.get("db") });

// 補完を裏で走らせる JSON の応答向け。共有キャッシュで足りず、AI の枠も残っていなければ
// PlanLimitError を返す（SSE は生成の直前に分かるので、ここでは確かめない）。
const findAiLimit = async (
	c: WordsContext,
	message: WordCompletionMessage,
	text: string,
): Promise<PlanLimitError | null> => {
	try {
		await assertAiCompletionAvailable(billingContext(c), message.userId);
		return null;
	} catch (error) {
		if (!(error instanceof PlanLimitError)) throw error;
		if (
			!isContextualCompletion(message) &&
			(await readMeaningCache(c.env.MEANING_CACHE, text, message.lang))
		) {
			return null;
		}
		return error;
	}
};

// 画像キーはクライアントが指定するので、他人の画像を指せないようにする。
const isForeignImageKey = (userId: string, imageKey: string | null | undefined): boolean =>
	Boolean(imageKey) && !isOwnObject(userId, imageKey as string);

// 埋め込みはクイズの近傍検索にだけ使うので、失敗しても先に進む（best-effort）。
const refreshEmbedding = (c: WordsContext, target: { wordId: string; userId: string; wordSetId: string }) =>
	generateWordEmbedding({ db: c.get("db"), ai: c.env.AI }, target);

// 補完を走らせて、終わったら埋め込みまで作る。
const completeAndEmbed = async (
	c: WordsContext,
	message: WordCompletionMessage,
	options?: Parameters<typeof runCompletionJob>[2],
): Promise<CompletionOutcome> => {
	const outcome = await runCompletionJob(completionJobDeps(c), message, options);
	if (outcome === "done") runInBackground(c, refreshEmbedding(c, message));
	return outcome;
};

// SSE の本文を返し、produce が送るイベントを順に流す。
// 切断されても produce は走り続け、保存まで終える。
// RPC クライアントの型は JSON の応答だけにしたいので、戻り値は never にする。
const respondWithEvents = (
	c: WordsContext,
	status: 200 | 201,
	produce: (send: (event: CompletionStreamEvent) => void, signal: AbortSignal) => Promise<void>,
): never => {
	const deadline = createDetachedDeadline();
	const events = createCompletionEventStream(deadline.start);
	runInBackground(
		c,
		produce(events.send, deadline.signal).finally(() => {
			deadline.clear();
			events.close();
		}),
	);
	return c.body(events.body, status, EVENT_STREAM_HEADERS) as never;
};

// 保存後の意味を完了として送る。
const sendDone = async (
	c: WordsContext,
	send: (event: CompletionStreamEvent) => void,
	{ userId, wordSetId, wordId }: { userId: string; wordSetId: string; wordId: string },
) => {
	const meanings = await findWordMeaningDetails(c.get("db"), userId, wordSetId, wordId);
	if (!meanings) {
		send({ type: "error", message: "言葉が見つかりません", retrying: false });
		return;
	}
	send({ type: "done", meanings, completionStatus: "done" });
};

// 生成途中を流しながら補完し、結果を done か error で知らせる。
const streamCompletion = async (
	c: WordsContext,
	send: (event: CompletionStreamEvent) => void,
	message: WordCompletionMessage,
	signal: AbortSignal,
	options?: Pick<NonNullable<Parameters<typeof runCompletionJob>[2]>, "statusWhenLimited">,
) => {
	const outcome = await completeAndEmbed(c, message, {
		...options,
		signal,
		onPartial: (meanings) => send({ type: "partial", meanings }),
	});
	if (outcome === "done") {
		await sendDone(c, send, message);
		return;
	}
	if (outcome === "limited") {
		send({ type: "error", message: LIMITED_MESSAGE, retrying: false, limit: "aiCompletions" });
		return;
	}
	const retrying = outcome === "retrying";
	send({ type: "error", message: retrying ? RETRYING_MESSAGE : FAILED_MESSAGE, retrying });
};

const words = new Hono<{ Bindings: Bindings; Variables: WordsRouteVariables }>()

	// セット内の単語一覧を取得（新しい順。nextCursor で続きを読む）
	.get(
		"/",
		zValidator("param", z.object({ setId: z.string() }), handleZodError),
		zValidator("query", WordListQuerySchema, handleZodError),
		async (c) => {
			const { setId } = c.req.valid("param");
			const { cursor, ...query } = c.req.valid("query");
			const after = cursor ? decodeCursor(cursor) : null;
			if (cursor && !after) {
				return c.json({ error: "Invalid cursor" }, 400);
			}
			const result = await getWordList(c.get("db"), c.get("userId"), setId, query, after);
			return c.json(result);
		}
	)
	// 言葉そのものだけの一覧 (/:wordId の上に定義する)
	.get(
		"/texts",
		zValidator("param", z.object({ setId: z.string() }), handleZodError),
		async (c) => {
			const { setId } = c.req.valid("param");
			const items = await getWordTexts(c.get("db"), c.get("userId"), setId);
			return c.json({ items });
		}
	)
	// 入力中の言葉の確認 (/:wordId の上に定義する)。AI は呼ばず、生成済みの候補だけ返す
	.get(
		"/lookup",
		zValidator("param", z.object({ setId: z.string() }), handleZodError),
		zValidator("query", WordLookupQuerySchema, handleZodError),
		async (c) => {
			const { setId } = c.req.valid("param");
			const text = c.req.valid("query").text.trim();
			if (!text) {
				return c.json({ existing: null, suggestion: null } satisfies WordLookupResponse);
			}
			const [existing, suggestion] = await Promise.all([
				getSameWord(c.get("db"), c.get("userId"), setId, text),
				readMeaningCache(c.env.MEANING_CACHE, text, "ja"),
			]);
			return c.json({ existing, suggestion } satisfies WordLookupResponse);
		}
	)
	// 単語検索 (/:wordId の上に定義する)
	.get(
		"/search",
		zValidator("param", z.object({ setId: z.string() }), handleZodError),
		zValidator("query", z.object({
			q: z.string(),
			limit: z.coerce.number().optional().default(10)
		}), handleZodError),
		async (c) => {
			const { setId } = c.req.valid("param");
			const { q, limit } = c.req.valid("query");

			const results = await searchWordList(c.get("db"), c.get("userId"), setId, q, limit);
			return c.json(results);
		}
	)
	// 単語詳細情報の取得 
	.get(
		"/:wordId",
		// パスパラメータの検証
		zValidator("param", z.object({ setId: z.string(), wordId: z.string() }), handleZodError),
		async (c) => {
			const { setId, wordId } = c.req.valid("param");
			const result = await getWordById(c.get("db"), c.get("userId"), setId, wordId);
			if (!result) {
				return c.json({ error: "Not Found", data: null } as const, 404);
			}
			return c.json({ error: null, data: result } as const);
		}
	)
	// 単語作成
	// Accept: text/event-stream なら、保存後の補完をそのまま流して返す。
	.post(
		"/",
		zValidator("param", z.object({ setId: z.string() }), handleZodError),
		zValidator("json", WordMutationRequestSchema, handleZodError),
		async (c) => {
			const { setId } = c.req.valid("param");
			const { text, locationLabel, imageKey, meanings, autoComplete, completionPrompt } = c.req.valid("json");
			const userId = c.get("userId");
			if (isForeignImageKey(userId, imageKey)) {
				return c.json({ error: "Invalid image key" }, 400);
			}
			if (!(await isOwnWordSet(c.get("db"), userId, setId))) {
				return c.json({ error: "Word set not found" }, 404);
			}

			// 補完ONかつ空欄がある場合のみ pending にして補完する。
			const shouldComplete = autoComplete && hasEmptyCompletionFields(meanings);
			let completionStatus: CompletionStatus = shouldComplete ? "pending" : "done";

			// 言葉の上限に達していれば 402（AI の上限は登録を止めない）
			const release = await assertCanCreateWord(billingContext(c), userId);
			const result = await createWord(
				c.get("db"),
				userId,
				setId,
				{ text, locationLabel, imageKey },
				meanings,
				{ completionStatus },
			).finally(release);
			const message: WordCompletionMessage = {
				wordId: result.id,
				userId,
				wordSetId: setId,
				lang: "ja",
				prompt: completionPrompt ?? null,
			};

			if (wantsEventStream(c)) {
				return respondWithEvents(c, 201, async (send, signal) => {
					send({ type: "created", wordId: result.id, completionStatus });
					if (shouldComplete) {
						await streamCompletion(c, send, message, signal);
					} else {
						await sendDone(c, send, message);
					}
				});
			}

			if (shouldComplete) {
				// カスタムprompt付きは文脈依存の生成になるため共有キャッシュを使わない。
				const cached = completionPrompt?.trim()
					? null
					: await readMeaningCache(c.env.MEANING_CACHE, text, "ja");

				if (cached) {
					// 既知語（キャッシュヒット）: AIを呼ばず同期で補完して即done。
					// 「補完中」を挟まず一覧に完成状態で戻せる。
					const outcome = await completeAndEmbed(c, message);
					completionStatus =
						outcome === "retrying" ? "pending" : outcome === "limited" ? "done" : outcome;
				} else if (await findAiLimit(c, message, text)) {
					await skipWordCompletion(c.get("db"), result.id, "done");
					completionStatus = "done";
				} else {
					// 未知語: 応答を返してから、この Worker で続けて補完する。
					const deadline = createDetachedDeadline();
					deadline.start();
					runInBackground(
						c,
						completeAndEmbed(c, message, { signal: deadline.signal }).finally(deadline.clear),
					);
				}
			}

			return c.json(
				{ error: null, data: { id: result.id, completionStatus } },
				201,
			);
		}
	)
	// 単語更新
	.put(
		"/:wordId",
		zValidator("param", z.object({ setId: z.string(), wordId: z.string() }), handleZodError),
		zValidator("json", WordMutationRequestSchema, handleZodError),
		async (c) => {
			const { setId, wordId } = c.req.valid("param");
			const { text, locationLabel, imageKey, meanings } = c.req.valid("json");
			const userId = c.get("userId");
			if (isForeignImageKey(userId, imageKey)) {
				return c.json({ error: "Invalid image key", data: null } as const, 400);
			}
			const before = await findWordForCompletion(c.get("db"), userId, setId, wordId);
			const found = await updateWord(c.get("db"), userId, setId, wordId, { text, locationLabel, imageKey }, meanings);
			if (!found) {
				return c.json({ error: "Word not found", data: null } as const, 404);
			}

			// 埋め込みは言葉と意味から作るので、そこが変わったときだけ作り直す
			const meaningsBySlot = [...meanings].sort((a, b) => a.slot - b.slot);
			if (
				before &&
				buildEmbeddingInput(before.text, before.meanings) !== buildEmbeddingInput(text, meaningsBySlot)
			) {
				runInBackground(c, refreshEmbedding(c, { wordId, userId, wordSetId: setId }));
			}
			return c.json({ error: null, data: { success: true } } as const);
		}
	)
	// チャット文脈つき再補完（編集画面のsend / failedのリトライ）
	// targets指定時はその欄だけ上書き再生成、省略時は空欄のみ補完する。
	.post(
		"/:wordId/complete",
		zValidator("param", z.object({ setId: z.string(), wordId: z.string() }), handleZodError),
		zValidator("json", WordRecompleteRequestSchema, handleZodError),
		async (c) => {
			const { setId, wordId } = c.req.valid("param");
			const { prompt, targets } = c.req.valid("json");
			const db = c.get("db");
			const userId = c.get("userId");

			// 所有スコープで対象を確認する。
			const target = await getWordById(db, userId, setId, wordId);
			if (!target) {
				return c.json({ error: "Not Found", data: null } as const, 404);
			}

			const message: WordCompletionMessage = {
				wordId,
				userId,
				wordSetId: setId,
				lang: "ja",
				prompt: prompt ?? null,
				targets: targets ?? null,
			};
			// 利用上限で補完しなかったときは、失敗していた言葉は失敗のままにする
			const statusWhenLimited = target.completionStatus === "failed" ? "failed" : "done";

			if (!wantsEventStream(c) && target.completionStatus !== "pending") {
				const limitError = await findAiLimit(c, message, target.text);
				if (limitError) throw limitError;
			}

			// 補完中表示に切り替える。すでに補完中なら何もしない
			// （連打・並行リクエストによる多重 AI 実行の防止）。
			const transitioned = await markWordCompletionPending(db, userId, setId, wordId);

			if (wantsEventStream(c)) {
				return respondWithEvents(c, 200, async (send, signal) => {
					if (!transitioned) {
						send({ type: "error", message: ALREADY_PENDING_MESSAGE, retrying: true });
						return;
					}
					await streamCompletion(c, send, message, signal, { statusWhenLimited });
				});
			}

			if (transitioned) {
				const deadline = createDetachedDeadline();
				deadline.start();
				runInBackground(
					c,
					completeAndEmbed(c, message, { signal: deadline.signal, statusWhenLimited }).finally(
						deadline.clear,
					),
				);
			}
			// 結果は応答のあとで決まる（失敗は言葉の completionStatus に現れる）
			return c.json(
				{ error: null, data: { id: wordId, completionStatus: "pending" as CompletionStatus } },
				202,
			);
		}
	)
	// 単語削除
	.delete(
		"/:wordId",
		zValidator("param", z.object({ setId: z.string(), wordId: z.string() }), handleZodError),
		async (c) => {
			const { setId, wordId } = c.req.valid("param");
			const db = c.get("db");
			const userId = c.get("userId");

			const target = await getWordById(db, userId, setId, wordId);

			await removeWord(db, userId, setId, wordId);

			if (target?.imageKey && isOwnObject(userId, target.imageKey)) {
				deleteImage(c.env.IMAGES_BUCKET, target.imageKey).catch((error) =>
					logError("r2.delete_failed", error, { requestId: requestIdOf(c.req.raw) }),
				);
			}

			return c.json({ error: null, data: { success: true } } as const);
		}
	);

export default words;