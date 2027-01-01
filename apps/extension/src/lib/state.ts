import type { PartialGeneratedMeaning } from "@hudeato/schema";

// 紙片に描く状態。service worker が作り、ページとポップアップはこれを描くだけにする。

export type SlipPhase =
	| "collecting" // 保存を頼んでいる
	| "writing" // 保存できて、意味を書いている
	| "collected"
	| "already" // もう集めた言葉
	| "removed" // 取り消した
	| "login"
	| "noSet"
	| "failed"; // 保存できなかった

export type SlipNotice =
	| "retrying" // 裏側で書き直している
	| "stillPending" // 待っても書き終わらない
	| "aiLimit"
	| "completionFailed"
	| "movePending" // 書き終えたら別のセットへ移す
	| "moveFailed"
	| "undoFailed";

export type SlipFailure =
	| "offline"
	| "rateLimited"
	| "wordLimit"
	| "forbidden"
	| "tooLong"
	| "server";

export interface SlipSet {
	id: string;
	name: string;
}

export interface SlipState {
	jobId: string;
	text: string;
	phase: SlipPhase;
	sets: SlipSet[];
	setId: string | null;
	wordId: string | null;
	meanings: PartialGeneratedMeaning[];
	/** 出典に残したページ名（残したことを知らせる） */
	sourceTitle: string | null;
	notice: SlipNotice | null;
	failure: SlipFailure | null;
	/** 上限に達したときの件数 */
	limitMax: number | null;
}

export const isInProgress = (state: SlipState): boolean =>
	state.phase === "collecting" || state.phase === "writing";
