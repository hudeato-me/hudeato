import { advancePace, FINISH_MS, INITIAL_PACE, type Pace } from "./pace";

// 欄を上から順に、墨が乗るように書いていく。

export interface InkSegment {
	element: HTMLElement;
	text: string;
}

// 墨が乾くまでの時間。過ぎたら文字ごとの入れ物を片付ける（styles の ink-in と合わせる）
const DRY_MS = 260;

export const createInkWriter = ({
	reducedMotion,
}: {
	reducedMotion: () => boolean;
}) => {
	let segments: InkSegment[] = [];
	let shown = new WeakMap<HTMLElement, number>();
	let pace: Pace = INITIAL_PACE;
	let deadline: number | null = null;
	let frame = 0;
	let previous = 0;

	const lengthOf = (segment: InkSegment) => Array.from(segment.text).length;
	const shownOf = (segment: InkSegment) =>
		Math.min(shown.get(segment.element) ?? 0, lengthOf(segment));

	const settle = (segment: InkSegment) => {
		segment.element.textContent = segment.text;
	};

	const write = (segment: InkSegment, count: number) => {
		const chars = Array.from(segment.text);
		const from = shownOf(segment);
		const chunk = document.createElement("span");
		chunk.className = "wet";
		chunk.textContent = chars.slice(from, from + count).join("");
		segment.element.append(chunk);
		shown.set(segment.element, from + count);
		if (from + count >= chars.length) {
			setTimeout(() => settleIfWritten(segment.element), DRY_MS);
		}
	};

	// 乾くまでの間に本文が伸びていることがあるので、いまの本文と突き合わせる
	const settleIfWritten = (element: HTMLElement) => {
		const segment = segments.find((candidate) => candidate.element === element);
		if (segment && shownOf(segment) >= lengthOf(segment)) settle(segment);
	};

	const tick = (now: number) => {
		const elapsed = Math.min(now - (previous || now - 16), 64);
		previous = now;
		const backlog = segments.reduce(
			(sum, segment) => sum + lengthOf(segment) - shownOf(segment),
			0,
		);
		const step = advancePace(
			pace,
			backlog,
			elapsed,
			deadline === null ? null : deadline - now,
		);
		pace = step.pace;
		let left = step.count;
		for (const segment of segments) {
			if (left <= 0) break;
			const count = Math.min(left, lengthOf(segment) - shownOf(segment));
			if (count <= 0) continue;
			write(segment, count);
			left -= count;
		}
		if (backlog - step.count > 0) {
			frame = requestAnimationFrame(tick);
		} else {
			frame = 0;
			previous = 0;
		}
	};

	return {
		/**
		 * 書くべき内容を差し替える。final は、これ以上は増えないこと。
		 * instant は、いま書かれたものではないとき（もう集めてあった意味など）。
		 */
		set(next: InkSegment[], final: boolean, instant = false) {
			const previousTexts = new Map(
				segments.map((segment) => [segment.element, segment.text]),
			);
			segments = next;
			for (const segment of segments) {
				const before = previousTexts.get(segment.element);
				const count = Math.min(
					shown.get(segment.element) ?? 0,
					Array.from(before ?? "").length,
				);
				const written = Array.from(before ?? "").slice(0, count).join("");
				const kept = Math.min(count, lengthOf(segment));
				shown.set(segment.element, kept);
				// 書いた分が新しい内容と違えば、同じ長さまで書き直す
				if (kept < count || !segment.text.startsWith(written)) {
					segment.element.textContent = Array.from(segment.text)
						.slice(0, kept)
						.join("");
				}
			}
			if (instant || reducedMotion()) {
				for (const segment of segments) {
					settle(segment);
					shown.set(segment.element, lengthOf(segment));
				}
				return;
			}
			deadline = final
				? (deadline ?? performance.now() + FINISH_MS)
				: null;
			if (!frame) frame = requestAnimationFrame(tick);
		},

		/** 最初から書き直す。 */
		reset() {
			cancelAnimationFrame(frame);
			frame = 0;
			previous = 0;
			deadline = null;
			pace = INITIAL_PACE;
			for (const segment of segments) segment.element.textContent = "";
			segments = [];
			shown = new WeakMap();
		},
	};
};
