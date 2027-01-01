import type { Queue } from "@cloudflare/workers-types";
import type { CompletionStatus } from "@hudeato/schema";
import { PlanLimitError } from "../billing/limits";
import {
	completeWord,
	failWordCompletion,
	type CompleteWordDeps,
	type CompleteWordOptions,
	type WordCompletionMessage,
} from "./completion";
import { skipWordCompletion } from "./repository";

// ===========================================================================
// リクエストを受けた Worker でそのまま補完する（キューを待たない）。
// 失敗したときだけキューに載せて再試行する。
// ===========================================================================

// waitUntil は応答を返し終えてから30秒で打ち切られる。打ち切られると言葉が
// 補完中のまま残るので、その前に生成を諦めてキューに引き継ぐ。
const DETACHED_DEADLINE_MS = 25_000;

// クライアントに応答を返し終えた（切断された）あとの残り時間を数える。
export const createDetachedDeadline = () => {
	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	return {
		signal: controller.signal,
		start: () => {
			timer ??= setTimeout(
				() => controller.abort(new Error("completion deadline exceeded")),
				DETACHED_DEADLINE_MS,
			);
		},
		clear: () => {
			if (timer !== undefined) clearTimeout(timer);
		},
	};
};

// 中断されたら、処理の終わりを待たずに失敗にする。
const untilAborted = (work: Promise<void>, signal?: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		const abort = () => reject(signal?.reason);
		signal?.addEventListener("abort", abort, { once: true });
		work
			.then(resolve, reject)
			.finally(() => signal?.removeEventListener("abort", abort));
		if (signal?.aborted) abort();
	});

// done=反映済み / retrying=キューで再試行 / failed=再試行にも載せられなかった
// limited=AI の利用上限で補完しなかった
export type CompletionOutcome = "done" | "retrying" | "failed" | "limited";

export interface CompletionJobDeps extends CompleteWordDeps {
	queue: Queue<WordCompletionMessage>;
}

// 背後で走らせるため、例外は投げずに結果で返す。
export const runCompletionJob = async (
	deps: CompletionJobDeps,
	message: WordCompletionMessage,
	options: Pick<CompleteWordOptions, "onPartial" | "signal"> & {
		// 利用上限で補完しなかったときに戻すステータス
		statusWhenLimited?: Exclude<CompletionStatus, "pending">;
	} = {},
): Promise<CompletionOutcome> => {
	const { statusWhenLimited = "done", ...completeOptions } = options;
	try {
		await untilAborted(
			completeWord(deps, message, {
				...completeOptions,
				// 作り直しはキューに任せ、失敗をすぐ画面に伝える
				retry: { attempts: 1 },
			}),
			options.signal,
		);
		return "done";
	} catch (error) {
		// 利用上限は再試行しても変わらないので、キューに載せない
		if (error instanceof PlanLimitError) {
			await skipWordCompletion(deps.db, message.wordId, statusWhenLimited);
			return "limited";
		}
		console.error("inline word completion failed", message.wordId, error);
	}

	try {
		await deps.queue.send(message);
		return "retrying";
	} catch (error) {
		console.error("failed to enqueue word completion", message.wordId, error);
	}

	try {
		await failWordCompletion(deps.db, message.wordId);
	} catch (error) {
		console.error("failed to mark word completion as failed", message.wordId, error);
	}
	return "failed";
};
