import type { SlipState } from "./state";

// 拡張機能の中で交わすメッセージの形。受け取る側の検証は background/validate.ts。

export interface Rect {
	left: number;
	top: number;
	width: number;
	height: number;
}

/** 言葉を見つけた場所で読み取ったもの */
export interface Capture {
	text: string;
	sentence: string | null;
}

/** ページ（またはポップアップ）→ service worker（1回きり） */
export type ContentMessage =
	| {
			type: "collect";
			capture: Capture;
			/** 紙片をそばに出すための位置。このフレームに出せないときは null */
			anchor: Rect | null;
			/** このフレームに紙片を出せるだけの広さがあるか */
			renderHere: boolean;
	  }
	| { type: "disableSite"; site: string };

/** 紙片から service worker への操作（port） */
export type SlipCommand =
	| { type: "attach"; jobId: string }
	| { type: "start"; capture: Capture }
	| { type: "undo" }
	| { type: "recollect" }
	| { type: "switchSet"; setId: string }
	| { type: "retry" }
	| { type: "rewrite" }
	| { type: "login" }
	| { type: "openWeb"; page: "home" | "word" | "plans" }
	| { type: "close" };

/** service worker → 紙片（port） */
export type SlipEvent = { type: "state"; state: SlipState } | { type: "gone" };

/** service worker → ページ */
export type PageMessage = {
	type: "hudeato:open";
	jobId: string;
	state: SlipState;
	anchor: Rect | null;
	/** キーボードから呼んだときは、動かさずに出す */
	instant: boolean;
};

export const SLIP_PORT = "slip";
export const OPEN_MESSAGE = "hudeato:open";
