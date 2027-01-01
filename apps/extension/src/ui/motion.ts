// 動きの定数。曲線・時間・ばねはここだけで決める。
// 最初の数コマで大半が動き、出るより去るほうが短い。移動はわずかにする。

export const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
/** 紙が去るとき */
export const EASE_IN = "cubic-bezier(0.4, 0, 1, 1)";
/** 筆の線 */
export const EASE_BRUSH = "cubic-bezier(0.22, 1, 0.36, 1)";

export const ENTER_MS = 200;
/** 閉じる操作への応答と、紙が去る時間 */
export const EXIT_MS = 120;
/** 選んだそばのボタンが出る時間 */
export const BUBBLE_ENTER_MS = 160;
/** ボタンを続けて出すときは、この間は演出を省く */
export const BUBBLE_WARM_MS = 300;
export const STROKE_MS = 320;
/** 行が増えたり空きが畳まれたりして、下の要素が移る時間 */
export const SETTLE_MS = 200;
/** これより大きな移動は、紙が歪むので滑らせない */
export const SETTLE_MAX_SHIFT = 120;
/** 着地で墨が一度沈む時間 */
export const SINK_MS = 240;

export const ENTER_SCALE = 0.96;
export const ENTER_SHIFT = 6;
export const EXIT_SHIFT = 3;
/** 言葉が弧を描くときの持ち上がり */
export const FLIGHT_LIFT = 12;

export interface Spring {
	stiffness: number;
	damping: number;
	mass: number;
}

/** 集める瞬間の着地。わずかに行き過ぎて収まる。 */
export const SPRING_PAPER: Spring = { stiffness: 420, damping: 30, mass: 1 };

// 残りが 1% を切ったら止まったとみなす
const REST_DISTANCE = 0.01;
const REST_VELOCITY = 0.15;
const MAX_FRAMES = 60;

/** ばねが 0 から 1 へ向かう位置を、1コマごとに返す（最後は必ず 1）。 */
export const springSamples = (
	{ stiffness, damping, mass }: Spring,
	frameMs = 1000 / 60,
): number[] => {
	const samples = [0];
	const step = 1 / 1000;
	let position = 0;
	let velocity = 0;
	while (samples.length < MAX_FRAMES) {
		for (let elapsed = 0; elapsed < frameMs; elapsed += 1) {
			const force = stiffness * (1 - position) - damping * velocity;
			velocity += (force / mass) * step;
			position += velocity * step;
		}
		const atRest =
			Math.abs(1 - position) < REST_DISTANCE &&
			Math.abs(velocity) < REST_VELOCITY;
		if (atRest) break;
		samples.push(position);
	}
	samples.push(1);
	return samples;
};
