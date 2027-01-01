import { EASE_OUT, SETTLE_MAX_SHIFT, SETTLE_MS } from "./motion";

/** 紙が現れる動きの名前。この間は紙そのものが動いているので、重ねて滑らせない */
export const ENTER_ANIMATION_ID = "enter";

// 行が書き足されたり空いた欄が畳まれたりしたとき、下の要素が跳ねないように
// 元の位置から滑らせる。高さは動かさず、要素の移動と紙の伸び縮み（transform）で見せる。

export interface ReflowPart {
	element: HTMLElement;
	/** この要素も追っている入れ物の中にあるときは、その入れ物（移動が二重にならないように） */
	within?: HTMLElement;
}

export const createReflow = ({
	container,
	paper,
	/** 下の端を固定して上へ伸びる紙片かどうか */
	isAbove,
	reducedMotion,
}: {
	/** 追う要素すべての offsetParent */
	container: HTMLElement;
	paper: HTMLElement;
	isAbove: () => boolean;
	reducedMotion: () => boolean;
}) => {
	let parts: ReflowPart[] = [];
	let tops = new Map<HTMLElement, number>();
	let height = 0;

	const glide = (element: HTMLElement, from: string) =>
		element.animate([{ transform: from }, { transform: "none" }], {
			duration: SETTLE_MS,
			easing: EASE_OUT,
			// 前の移動が終わる前に次が来ても、いまの見た目から続ける
			composite: "add",
		});

	// 大きな入れ替え（取り消しなど）は、伸び縮みにすると紙が歪むので動かさない
	const isSmall = (shift: number) =>
		Math.abs(shift) >= 1 && Math.abs(shift) <= SETTLE_MAX_SHIFT;

	const settle = () => {
		const nextHeight = container.offsetHeight;
		const above = isAbove();
		const next = new Map<HTMLElement, number>();
		for (const { element } of parts) {
			if (element.offsetHeight === 0) continue;
			// 固定されている側の端から測ると、どちらへ伸びる紙でも同じ計算で済む
			next.set(element, element.offsetTop - (above ? nextHeight : 0));
		}
		const shiftOf = (element: HTMLElement) => {
			const before = tops.get(element);
			const after = next.get(element);
			return before === undefined || after === undefined ? 0 : before - after;
		};
		const isEntering = paper
			.getAnimations()
			.some(
				(animation) =>
					animation.id === ENTER_ANIMATION_ID &&
					animation.playState === "running",
			);
		if (height > 0 && nextHeight > 0 && !isEntering && !reducedMotion()) {
			for (const { element, within } of parts) {
				const shift = shiftOf(element) - (within ? shiftOf(within) : 0);
				if (isSmall(shift)) glide(element, `translateY(${shift}px)`);
			}
			if (isSmall(height - nextHeight)) {
				paper.style.transformOrigin = above ? "50% 100%" : "50% 0";
				glide(paper, `scaleY(${height / nextHeight})`);
			}
		}
		tops = next;
		height = nextHeight;
	};

	// 大きさの変化は、配置のあと描く前に届くので、跳ねた形は一度も見えない
	const observer = new ResizeObserver(settle);
	observer.observe(container);

	return {
		/** 追う要素を差し替える。 */
		track(next: ReflowPart[]) {
			parts = next;
			for (const { element } of parts) observer.observe(element);
		},
	};
};
