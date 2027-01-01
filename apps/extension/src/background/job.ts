import {
	WORD_TEXT_MAX_LENGTH,
	type CompletionStreamEvent,
} from "@hudeato/schema";
import type { Capture } from "../lib/messages";
import { isInProgress, type SlipFailure, type SlipState } from "../lib/state";
import { ApiError, type ApiClient, type WordDetail } from "./api";

// 言葉1つを集めてから紙片を閉じるまでの流れ。
// service worker は途中で止められることがあるので、続きに要るものは record にまとめて保存する。

export interface JobRecord {
	state: SlipState;
	capture: Capture;
	/** 出典の欄に残す文脈 */
	source: string | null;
	/** 言葉が実際に入っているセット（移している間は state.setId と違う） */
	wordSetId: string | null;
	/** 保存を頼んだセット。返事を受け取れなかったとき、自分が作った言葉かを見分ける */
	requestedSetId: string | null;
	/** 書き終えたら移す先 */
	pendingSetId: string | null;
	/** 取り消しを頼まれた（保存の返事がまだ無いこともある） */
	undoRequested: boolean;
}

export interface JobDeps {
	api: ApiClient;
	getSelectedSetId: () => Promise<string | null>;
	selectSet: (setId: string) => Promise<void>;
	save: (record: JobRecord) => void;
	emit: (state: SlipState) => void;
	delay: (ms: number) => Promise<void>;
}

const POLL_INTERVAL_MS = 1500;
const POLL_ATTEMPTS = 40;
// 生成の途中経過は細かく届くので、保存は間引く
const PARTIAL_SAVE_INTERVAL_MS = 500;

export const createJobRecord = (
	jobId: string,
	capture: Capture,
	source: string | null,
	sourceTitle: string | null,
): JobRecord => ({
	state: {
		jobId,
		text: capture.text,
		phase: "collecting",
		sets: [],
		setId: null,
		wordId: null,
		meanings: [],
		sourceTitle,
		notice: null,
		failure: null,
		limitMax: null,
	},
	capture,
	source,
	wordSetId: null,
	requestedSetId: null,
	pendingSetId: null,
	undoRequested: false,
});

const failureOf = (error: unknown): SlipFailure => {
	if (!(error instanceof ApiError)) return "server";
	switch (error.kind) {
		case "offline":
		case "rateLimited":
		case "forbidden":
			return error.kind;
		case "limit":
			return error.limit?.kind === "words" ? "wordLimit" : "server";
		default:
			return "server";
	}
};

export class CaptureJob {
	// 操作のやり直しが始まったら、前の通信の結果は捨てる
	private generation = 0;
	private controller: AbortController | null = null;
	private active = 0;
	private lastSavedAt = 0;

	constructor(
		readonly record: JobRecord,
		private readonly deps: JobDeps,
	) {}

	get state(): SlipState {
		return this.record.state;
	}

	/** 通信の途中かどうか。途中なら、つなぎ直した画面には今の状態を送るだけでよい。 */
	get isBusy(): boolean {
		return this.active > 0;
	}

	start(): Promise<void> {
		this.record.undoRequested = false;
		return this.track(() => this.collect(this.state.setId));
	}

	/** service worker が止まって通信を失ったあと、保存した記録から続ける。 */
	recover(): Promise<void> {
		const { wordSetId, requestedSetId } = this.record;
		const waiting =
			isInProgress(this.state) || this.state.notice === "retrying";
		if (!waiting) return Promise.resolve();
		const { wordId } = this.state;
		// 保存の返事まで受け取っていれば、書き終わりを待つだけでよい
		if (wordId && wordSetId) {
			return this.track(async () => {
				const run = this.begin();
				await this.poll(run, wordSetId, wordId);
				await this.applyPendingMove(run);
			});
		}
		return this.track(() => this.collect(requestedSetId ?? this.state.setId));
	}

	recollect(): Promise<void> {
		if (this.state.phase !== "removed") return Promise.resolve();
		this.record.requestedSetId = null;
		return this.start();
	}

	retry(): Promise<void> {
		const { phase } = this.state;
		// ログインや最初のセット作りから戻ってきたときも、ここから続ける
		if (phase !== "failed" && phase !== "login" && phase !== "noSet") {
			return Promise.resolve();
		}
		return this.start();
	}

	/** 意味を書けなかった言葉を、もう一度書く。 */
	rewrite(): Promise<void> {
		const { wordId, notice } = this.state;
		const setId = this.record.wordSetId;
		const canRewrite =
			notice === "completionFailed" || notice === "stillPending";
		if (!wordId || !setId || !canRewrite) return Promise.resolve();
		return this.track(async () => {
			const run = this.begin();
			this.update(run, { phase: "writing", notice: null, meanings: [] });
			try {
				await this.follow(
					run,
					setId,
					this.deps.api.completeWord(setId, wordId, this.controller?.signal),
				);
				await this.applyPendingMove(run);
			} catch (error) {
				this.update(run, {
					phase: "collected",
					notice: "completionFailed",
				});
				console.warn("hudeato: rewrite failed", error);
			}
		});
	}

	undo(): Promise<void> {
		const { phase, wordId } = this.state;
		// すでに集めていた言葉は、ここからは消さない
		if (phase !== "collecting" && phase !== "writing" && phase !== "collected") {
			return Promise.resolve();
		}
		const setId = this.record.wordSetId;
		this.record.undoRequested = true;
		this.record.pendingSetId = null;

		// 保存の返事がまだなら、返事を受け取った時点で消す
		if (!wordId || !setId) {
			this.commit({ phase: "removed", notice: null });
			return Promise.resolve();
		}
		const before = { ...this.state };
		return this.track(async () => {
			const run = this.begin();
			this.update(run, { phase: "removed", notice: null });
			try {
				await this.remove(setId, wordId);
			} catch (error) {
				this.record.undoRequested = false;
				this.update(run, {
					...before,
					phase: "collected",
					notice: "undoFailed",
				});
				console.warn("hudeato: undo failed", error);
			}
		});
	}

	async switchSet(setId: string): Promise<void> {
		if (!this.state.sets.some((set) => set.id === setId)) return;
		await this.deps.selectSet(setId);
		const { phase } = this.state;

		if (phase === "collecting" || phase === "writing") {
			const isBack = setId === this.record.wordSetId;
			this.record.pendingSetId = isBack ? null : setId;
			this.commit({ setId, notice: isBack ? null : "movePending" });
			return;
		}
		if (phase === "collected") {
			await this.track(() => this.move(setId));
			return;
		}
		this.record.undoRequested = false;
		this.record.requestedSetId = null;
		this.commit({ setId });
		await this.track(() => this.collect(setId));
	}

	private async collect(preferredSetId: string | null): Promise<void> {
		const run = this.begin();
		this.record.wordSetId = null;
		this.record.pendingSetId = null;
		this.update(run, {
			phase: "collecting",
			wordId: null,
			meanings: [],
			notice: null,
			failure: null,
			limitMax: null,
		});
		try {
			const sets = await this.deps.api.listSets();
			if (sets.length === 0) {
				this.update(run, { phase: "noSet", sets, setId: null });
				return;
			}
			const wanted = preferredSetId ?? (await this.deps.getSelectedSetId());
			const setId = (sets.find((set) => set.id === wanted) ?? sets[0]).id;
			this.update(run, { sets, setId });

			const text = this.record.capture.text;
			if (text.length > WORD_TEXT_MAX_LENGTH) {
				this.update(run, { phase: "failed", failure: "tooLong" });
				return;
			}

			const { existing, suggestion } = await this.deps.api.lookup(setId, text);
			if (this.isStale(run)) return;
			if (existing) {
				await this.showExisting(run, setId, existing.id);
				return;
			}
			// 誰かが同じ言葉を集めていれば、意味はすぐ見せられる
			if (suggestion) this.update(run, { meanings: suggestion });
			if (this.record.undoRequested) return;

			await this.create(run, setId);
			await this.applyPendingMove(run);
		} catch (error) {
			this.fail(run, error);
		}
	}

	private create(run: number, setId: string, onCreated?: () => Promise<void>) {
		this.record.requestedSetId = setId;
		this.deps.save(this.record);
		const { text } = this.record.capture;
		const events = this.deps.api.createWord(
			setId,
			{
				text,
				autoComplete: true,
				meanings: [{ slot: 1, meaning: "", source: this.record.source }],
			},
			this.controller?.signal,
		);
		return this.follow(run, setId, events, onCreated);
	}

	private async follow(
		run: number,
		setId: string,
		events: AsyncIterable<CompletionStreamEvent>,
		onCreated?: () => Promise<void>,
	): Promise<void> {
		let settled = false;
		try {
			for await (const event of events) {
				if (this.isStale(run)) return;
				if (event.type === "created") {
					this.record.wordSetId = setId;
					// 移すときの元の言葉は、移した先に作れてから消す
					await onCreated?.().catch((error) =>
						console.warn("hudeato: could not remove the original", error),
					);
					if (this.record.undoRequested) {
						await this.removeCancelled(run, setId, event.wordId);
						return;
					}
					this.update(run, { phase: "writing", wordId: event.wordId });
					continue;
				}
				if (event.type === "partial") {
					this.update(run, { meanings: event.meanings }, { throttle: true });
					continue;
				}
				if (event.type === "done") {
					this.update(run, {
						phase: "collected",
						meanings: event.meanings,
						notice: this.record.pendingSetId ? "movePending" : null,
					});
					settled = true;
				} else if (event.limit === "aiCompletions") {
					this.update(run, {
						phase: "collected",
						meanings: [],
						notice: "aiLimit",
					});
					settled = true;
				} else if (event.retrying) {
					this.update(run, { notice: "retrying" });
				} else {
					this.update(run, {
						phase: "collected",
						notice: "completionFailed",
					});
					settled = true;
				}
			}
		} catch (error) {
			// 保存まで済んでいれば、通信が切れても書き終わりを確かめられる
			if (!this.state.wordId) throw error;
		}
		if (settled || this.isStale(run)) return;
		const { wordId } = this.state;
		if (!wordId) {
			if (this.record.undoRequested) return;
			throw new ApiError("server");
		}
		await this.poll(run, setId, wordId);
	}

	// 裏で書いている意味を、言葉の詳細を読み直して待つ。
	private async poll(run: number, setId: string, wordId: string) {
		for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt += 1) {
			await this.deps.delay(POLL_INTERVAL_MS);
			if (this.isStale(run)) return;
			let word: WordDetail;
			try {
				word = await this.deps.api.getWord(setId, wordId);
			} catch (error) {
				if (error instanceof ApiError && error.kind === "notFound") {
					this.update(run, { phase: "removed", notice: null });
					return;
				}
				continue;
			}
			if (this.isStale(run)) return;
			if (word.completionStatus === "pending") continue;
			const phase = this.state.phase === "already" ? "already" : "collected";
			this.update(
				run,
				word.completionStatus === "done"
					? { phase, meanings: word.meanings, notice: null }
					: { phase, notice: "completionFailed" },
			);
			return;
		}
		this.update(run, {
			phase: this.state.phase === "already" ? "already" : "collected",
			notice: "stillPending",
		});
	}

	private async showExisting(run: number, setId: string, wordId: string) {
		const word = await this.deps.api.getWord(setId, wordId);
		if (this.isStale(run)) return;
		this.record.wordSetId = setId;
		// 返事を受け取れなかった保存が実は通っていたなら、今回集めた言葉として扱う
		const isOurs = this.record.requestedSetId === setId;
		const isPending = word.completionStatus === "pending";
		this.update(run, {
			phase: !isOurs ? "already" : isPending ? "writing" : "collected",
			wordId,
			meanings: word.meanings,
			notice:
				word.completionStatus === "failed" ? "completionFailed" : null,
		});
		if (isPending) await this.poll(run, setId, wordId);
	}

	private async applyPendingMove(run: number) {
		const target = this.record.pendingSetId;
		if (!target || this.isStale(run) || this.state.phase !== "collected") return;
		this.record.pendingSetId = null;
		await this.move(target);
	}

	// 集めたばかりの言葉を別のセットへ移す。先に作ってから消すので、失敗しても言葉は残る。
	private async move(targetSetId: string): Promise<void> {
		const fromSetId = this.record.wordSetId;
		const fromWordId = this.state.wordId;
		if (!fromSetId || !fromWordId || fromSetId === targetSetId) {
			this.commit({ setId: fromSetId, notice: null });
			return;
		}
		const before = { ...this.state, setId: fromSetId };
		const run = this.begin();
		const removeOriginal = () => this.remove(fromSetId, fromWordId);
		this.update(run, { phase: "collecting", setId: targetSetId, notice: null });
		try {
			const { existing } = await this.deps.api.lookup(
				targetSetId,
				this.record.capture.text,
			);
			if (existing) {
				await removeOriginal();
				this.record.requestedSetId = null;
				await this.showExisting(run, targetSetId, existing.id);
				return;
			}
			this.update(run, { wordId: null });
			await this.create(run, targetSetId, removeOriginal);
			await this.applyPendingMove(run);
		} catch (error) {
			if (this.state.wordId && this.record.wordSetId === targetSetId) return;
			this.record.wordSetId = fromSetId;
			this.record.requestedSetId = fromSetId;
			this.update(run, { ...before, phase: "collected", notice: "moveFailed" });
			console.warn("hudeato: move failed", error);
		}
	}

	// 保存の返事より先に取り消されていた言葉を消す。消せなければ、残ったことを知らせる。
	private async removeCancelled(run: number, setId: string, wordId: string) {
		try {
			await this.remove(setId, wordId);
		} catch (error) {
			this.record.undoRequested = false;
			this.update(run, { phase: "collected", wordId, notice: "undoFailed" });
			console.warn("hudeato: undo failed", error);
		}
	}

	private async remove(setId: string, wordId: string): Promise<void> {
		try {
			await this.deps.api.deleteWord(setId, wordId);
		} catch (error) {
			if (error instanceof ApiError && error.kind === "notFound") return;
			throw error;
		}
	}

	private fail(run: number, error: unknown) {
		if (this.isStale(run)) return;
		if (error instanceof ApiError && error.kind === "unauthorized") {
			this.update(run, { phase: "login", notice: null });
			return;
		}
		if (this.record.undoRequested) return;
		const failure = failureOf(error);
		if (failure === "server") console.warn("hudeato: collect failed", error);
		this.update(run, {
			phase: "failed",
			failure,
			limitMax: error instanceof ApiError ? (error.limit?.max ?? null) : null,
		});
	}

	private begin(): number {
		this.controller?.abort();
		this.controller = new AbortController();
		this.generation += 1;
		return this.generation;
	}

	private isStale(run: number): boolean {
		return run !== this.generation;
	}

	private update(
		run: number,
		changes: Partial<SlipState>,
		options?: { throttle?: boolean },
	) {
		if (this.isStale(run)) return;
		// 取り消したあとは、遅れて届いた結果で画面を戻さない
		if (this.record.undoRequested && this.state.phase === "removed") {
			const rest = { ...changes };
			delete rest.phase;
			this.commit(rest, options);
			return;
		}
		this.commit(changes, options);
	}

	private commit(
		changes: Partial<SlipState>,
		{ throttle = false }: { throttle?: boolean } = {},
	) {
		this.record.state = { ...this.record.state, ...changes };
		this.deps.emit(this.record.state);
		const now = Date.now();
		if (throttle && now - this.lastSavedAt < PARTIAL_SAVE_INTERVAL_MS) return;
		this.lastSavedAt = now;
		this.deps.save(this.record);
	}

	private async track(operation: () => Promise<void>): Promise<void> {
		this.active += 1;
		try {
			await operation();
		} finally {
			this.active -= 1;
			this.deps.save(this.record);
		}
	}
}
