// 届いた文字を、筆が進む速さで見せるための速度。受信は細切れでも、書く手は止めない。

// 1秒あたりの文字数の下限（少ししか届いていなくても、ゆっくり進み続ける）
const MIN_RATE = 40;
// 溜まった文字を、およそこの秒数で追いつく
const CATCH_UP_SECONDS = 0.7;
// 書き終わりが分かってから、全部を見せ切るまでの時間
export const FINISH_MS = 380;
// 速さの変化をなめらかにする割合
const SMOOTHING = 0.18;

export interface Pace {
	/** 1秒あたりの文字数 */
	rate: number;
	/** 端数を含めた、次のフレームに書ける文字数 */
	budget: number;
}

export const INITIAL_PACE: Pace = { rate: MIN_RATE, budget: 0 };

/**
 * このフレームで書く文字数と、次の速さを返す。
 * remainingMs は書き終わりが分かっているときの残り時間（分からなければ null）。
 */
export const advancePace = (
	pace: Pace,
	backlog: number,
	frameMs: number,
	remainingMs: number | null,
): { pace: Pace; count: number } => {
	if (backlog <= 0) return { pace: { ...pace, budget: 0 }, count: 0 };
	const target = Math.max(MIN_RATE, backlog / CATCH_UP_SECONDS);
	let rate = pace.rate + (target - pace.rate) * SMOOTHING;
	if (remainingMs !== null) {
		// 残り時間の中で必ず書き切る
		rate = Math.max(rate, (backlog * 1000) / Math.max(remainingMs, frameMs));
	}
	const budget = pace.budget + (rate * frameMs) / 1000;
	const count = Math.min(backlog, Math.floor(budget));
	return { pace: { rate, budget: budget - count }, count };
};
