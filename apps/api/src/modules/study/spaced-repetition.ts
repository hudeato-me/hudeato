// 間隔反復（SM-2 ベース）のスケジューリング。
// 今の review_state とレビュー結果から、次の review_state を計算する純粋関数だけを置く。
// DB には触れない（保存は repository 側の役割）。
//
// 元の SM-2 は回答の質を 0〜5 の6段階で受け取るが、このアプリのレビュー結果は
// 「覚えていた / 覚えていなかった」の2値（クイズの正誤・カードの左右スワイプ）なので、
// 2値に合わせて簡略化している。

const DAY_MS = 24 * 60 * 60 * 1000;

// アルゴリズムの係数。運用しながら調整できるよう、1か所にまとめて差し替え可能にする。
export type SpacedRepetitionConfig = {
	// 初めて覚えていたときの間隔（日）
	firstIntervalDays: number;
	// 2回続けて覚えていたときの間隔（日）
	secondIntervalDays: number;
	// 忘れていたときの間隔（日）。短く戻して早めに再出題する
	lapseIntervalDays: number;
	// 間隔の上限（日）。どれだけ覚えていても、これより先には延ばさない
	maxIntervalDays: number;
	// 新規の言葉の難易度係数。3回目以降は「前回の間隔 × 係数」で延びる
	initialEaseFactor: number;
	// 難易度係数の下限。忘れ続けても間隔が延びなくならないようにする
	minEaseFactor: number;
	// 覚えていたときに係数へ足す値
	easeDeltaOnRemembered: number;
	// 忘れていたときに係数へ足す値（負の値で、以後の延び方を緩やかにする）
	easeDeltaOnForgotten: number;
};

export const DEFAULT_SPACED_REPETITION_CONFIG: SpacedRepetitionConfig = {
	firstIntervalDays: 1,
	secondIntervalDays: 3,
	lapseIntervalDays: 1,
	maxIntervalDays: 365,
	initialEaseFactor: 2.5,
	minEaseFactor: 1.3,
	easeDeltaOnRemembered: 0,
	easeDeltaOnForgotten: -0.2,
};

// スケジューリングに使う状態（review_state の該当列と同じ意味）。
export type ReviewSchedule = {
	// 次回出題日。一度もスケジュールされていなければ null
	nextReviewAt: Date | null;
	intervalDays: number;
	easeFactor: number;
};

// 一度もレビューしていない意味の初期状態。
export const initialReviewSchedule = (
	config: SpacedRepetitionConfig = DEFAULT_SPACED_REPETITION_CONFIG,
): ReviewSchedule => ({
	nextReviewAt: null,
	intervalDays: 0,
	easeFactor: config.initialEaseFactor,
});

// 浮動小数の誤差が積み重ならないよう、係数は小数第2位で丸めて持つ。
const roundEaseFactor = (value: number) => Math.round(value * 100) / 100;

const addDays = (from: Date, days: number) =>
	new Date(from.getTime() + days * DAY_MS);

// 予定どおり（またはそれより遅く）覚えていたときの次の間隔（日）。
// 正解した回数ではなく、今の間隔から決める（早く解いて間隔が中途半端な値になっていても、
// 同じ式で続きを計算できる）。
const fullIntervalWhenRemembered = (
	current: ReviewSchedule,
	easeFactor: number,
	config: SpacedRepetitionConfig,
) => {
	if (current.intervalDays < config.secondIntervalDays) {
		return config.secondIntervalDays;
	}
	// 係数が小さくても必ず1日は延びるようにする
	const grown = Math.max(
		Math.round(current.intervalDays * easeFactor),
		current.intervalDays + 1,
	);
	return Math.min(grown, config.maxIntervalDays);
};

// 予定の間隔のうち、実際に空いた割合（0〜1）。
// 期限前でも出題するため、早く解いたぶんだけ間隔の延びを小さくするのに使う。
// 前回のレビュー時刻は「次回出題日 − 間隔」から逆算する（別の列を持たずに済ませる）。
// 予定より遅れても 1 を超えない（遅れたぶんまで延ばすと、延びすぎる）。
const elapsedRatio = (
	nextReviewAt: Date,
	intervalDays: number,
	now: Date,
) => {
	const intervalMs = intervalDays * DAY_MS;
	const lastReviewedAtMs = nextReviewAt.getTime() - intervalMs;
	const ratio = (now.getTime() - lastReviewedAtMs) / intervalMs;
	return Math.min(Math.max(ratio, 0), 1);
};

// レビュー結果を反映した次のスケジュールを返す。引数は書き換えない。
// remembered: 覚えていたか（クイズの correct / カードの known が true）
// now: レビューした時刻。次回出題日はここから数える
export const scheduleNextReview = (
	current: ReviewSchedule & { rememberedAt?: Date | null },
	remembered: boolean,
	now: Date,
	config: SpacedRepetitionConfig = DEFAULT_SPACED_REPETITION_CONFIG,
): ReviewSchedule => {
	if (!remembered) {
		// 忘れていた: 間隔を短く戻して、以後の延び方も緩やかにする。
		// ただし、前回も忘れた言葉を期限前にまた間違えたときは、
		// 係数をそれ以上下げない。忘れた言葉は同じ日にもう一度出題されるので、
		// 下げ続けると数回の解き直しだけで下限まで落ち、二度と戻らなくなる。
		const isRelearning =
			current.rememberedAt === null &&
			current.nextReviewAt !== null &&
			current.intervalDays > 0 &&
			current.intervalDays <= config.lapseIntervalDays &&
			elapsedRatio(current.nextReviewAt, current.intervalDays, now) < 1;
		return {
			nextReviewAt: addDays(now, config.lapseIntervalDays),
			intervalDays: config.lapseIntervalDays,
			easeFactor: isRelearning
				? current.easeFactor
				: roundEaseFactor(
						Math.max(
							current.easeFactor + config.easeDeltaOnForgotten,
							config.minEaseFactor,
						),
					),
		};
	}

	const easeFactor = roundEaseFactor(
		Math.max(
			current.easeFactor + config.easeDeltaOnRemembered,
			config.minEaseFactor,
		),
	);

	// 初めて、または P4 より前の状態: 最初の間隔から始める
	if (current.nextReviewAt === null || current.intervalDays <= 0) {
		return {
			nextReviewAt: addDays(now, config.firstIntervalDays),
			intervalDays: config.firstIntervalDays,
			easeFactor,
		};
	}

	const fullIntervalDays = fullIntervalWhenRemembered(
		current,
		easeFactor,
		config,
	);
	const ratio = elapsedRatio(current.nextReviewAt, current.intervalDays, now);

	// 予定どおり（またはそれより遅い）: 満額延ばす。
	// 間隔が上限に達していて延びない場合も、次回出題日は必ず今から数え直す
	// （数え直さないと、期限切れのまま残り続ける）。
	if (ratio >= 1) {
		return {
			nextReviewAt: addDays(now, fullIntervalDays),
			intervalDays: fullIntervalDays,
			easeFactor,
		};
	}

	// 予定より早い: 空いた割合のぶんだけ延ばす
	const intervalDays = Math.round(fullIntervalDays * ratio);

	// 早すぎて今の間隔より延びない: 記憶の定着を確かめたことにならないので、予定はそのまま
	if (intervalDays <= current.intervalDays) {
		return { ...current };
	}

	return {
		nextReviewAt: addDays(now, intervalDays),
		intervalDays,
		easeFactor,
	};
};
