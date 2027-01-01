import type { ContentMessage, Rect } from "../lib/messages";
import { readSettings } from "../lib/settings";
import { looksLikeWord } from "../lib/text";
import { h, inkStroke, moreIcon } from "../ui/dom";
import { BUBBLE_WARM_MS, EXIT_MS } from "../ui/motion";
import { getLayer } from "./layer";
import {
	anchorFor,
	canRenderHere,
	readSelection,
	type Selected,
} from "./selection";
import { openSlipText } from "./slip-controller";

// 言葉を選んだそばに出す小さなボタン。

const SETTLE_MS = 220;
const GAP = 8;
const MARGIN = 6;

// 埋め込みのフレームでは、ページ全体のサイトを基準にする
const currentSite = (): string => {
	const origins = location.ancestorOrigins;
	if (origins && origins.length > 0) {
		try {
			return new URL(origins[origins.length - 1]).hostname;
		} catch {
			// origin が null のフレームは、自分のホスト名を使う
		}
	}
	return location.hostname;
};

export const startBubble = () => {
	let enabled = false;
	let bubble: HTMLElement | null = null;
	let selected: Selected | null = null;
	let pressing = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let frame = 0;
	let hiddenAt = 0;
	let byKeyboard = false;
	const site = currentSite();

	const hide = () => {
		clearTimeout(timer);
		const leaving = bubble;
		bubble = null;
		selected = null;
		if (!leaving) return;
		hiddenAt = performance.now();
		leaving.inert = true;
		leaving.classList.add("leaving");
		setTimeout(() => leaving.remove(), EXIT_MS);
	};

	const position = () => {
		const rect = selected?.rects()?.last;
		if (!bubble || !rect) return hide();
		const { offsetWidth: width, offsetHeight: height } = bubble;
		const viewportWidth = document.documentElement.clientWidth;
		const end = rect.left + rect.width;
		const clampLeft = (value: number) =>
			Math.max(Math.min(value, viewportWidth - width - MARGIN), MARGIN);
		// 選んだ言葉の終わりの下。下に出せなければ上
		let top = rect.top + rect.height + GAP;
		let left = clampLeft(end - width / 2);
		let origin = "50% 0";
		if (top + height > window.innerHeight - 2) {
			top = rect.top - height - GAP;
			origin = "50% 100%";
		}
		// 低いフレームでは上下に入らないので、言葉の横に置く
		if (top < 0) {
			top = Math.max(
				Math.min(
					rect.top + rect.height / 2 - height / 2,
					window.innerHeight - height,
				),
				0,
			);
			const after = end + GAP;
			const fitsAfter = after + width <= viewportWidth - MARGIN;
			left = clampLeft(fitsAfter ? after : rect.left - width - GAP);
			origin = fitsAfter ? "0 50%" : "100% 50%";
		}
		// 出る向きは、選んだ言葉の側から
		bubble.style.transformOrigin = origin;
		const offScreen = rect.top + rect.height < 0 || rect.top > window.innerHeight;
		bubble.style.visibility = offScreen ? "hidden" : "visible";
		bubble.style.left = `${left}px`;
		bubble.style.top = `${top}px`;
	};

	const collect = (event: Event) => {
		if (!event.isTrusted || !selected) return;
		const anchor: Rect | null = anchorFor(selected);
		const message: ContentMessage = {
			type: "collect",
			capture: { text: selected.text, sentence: selected.sentence },
			anchor,
			renderHere: canRenderHere(),
		};
		hide();
		void chrome.runtime.sendMessage(message);
	};

	const menu = (event: Event) => {
		if (!event.isTrusted || !bubble) return;
		const disable = h(
			"button",
			{ type: "button", class: "button" },
			"このサイトでは出さない",
		);
		disable.addEventListener("click", (click) => {
			if (!click.isTrusted) return;
			hide();
			void chrome.runtime.sendMessage({
				type: "disableSite",
				site,
			} satisfies ContentMessage);
		});
		bubble.replaceChildren(disable);
		// キーボードで開いたときだけ、行き先にフォーカスを移す
		if ((event as MouseEvent).detail === 0) disable.focus();
		position();
	};

	const show = () => {
		if (!enabled || pressing || !chrome.runtime?.id) return;
		const found = readSelection();
		// 入力中の邪魔にならないよう、書いている場所の選択には出さない
		if (!found || found.editable || !looksLikeWord(found.text)) return hide();
		if (openSlipText() === found.text.trim()) return hide();

		const wasShowing =
			bubble !== null || performance.now() - hiddenAt < BUBBLE_WARM_MS;
		bubble?.remove();
		bubble = null;
		selected = found;
		const collectButton = h(
			"button",
			{ type: "button", class: "button collect" },
			inkStroke("mark"),
			"集める",
		);
		collectButton.addEventListener("click", collect);
		const more = h(
			"button",
			{ type: "button", class: "button icon-only", "aria-label": "表示の設定" },
			moreIcon(),
		);
		more.addEventListener("click", menu);
		// キーボードで選んだときと、続けて選び直すときは、動かさずに出す
		const instant = byKeyboard || wasShowing;
		bubble = h(
			"div",
			{ class: instant ? "bubble instant" : "bubble" },
			collectButton,
			more,
		);
		// 押した拍子に選択が外れないようにする
		bubble.addEventListener("pointerdown", (event) => event.preventDefault());
		bubble.addEventListener("mousedown", (event) => event.preventDefault());

		const layer = getLayer();
		layer.raise(found.element);
		layer.root.append(bubble);
		position();
	};

	const schedule = () => {
		clearTimeout(timer);
		timer = setTimeout(show, SETTLE_MS);
	};

	const isInBubble = (event: Event) =>
		bubble !== null && event.composedPath().includes(getLayer().host);

	document.addEventListener(
		"pointerdown",
		(event) => {
			if (isInBubble(event)) return;
			pressing = true;
			byKeyboard = false;
			hide();
		},
		true,
	);
	for (const type of ["pointerup", "pointercancel"] as const) {
		document.addEventListener(
			type,
			(event) => {
				pressing = false;
				if (!isInBubble(event)) schedule();
			},
			true,
		);
	}
	document.addEventListener("selectionchange", () => {
		const selection = window.getSelection();
		if (selection?.isCollapsed && !bubble?.matches(":focus-within")) {
			hide();
			return;
		}
		if (!pressing) schedule();
	});
	document.addEventListener(
		"keydown",
		(event) => {
			byKeyboard = true;
			if (event.key === "Escape") hide();
		},
		true,
	);
	const follow = () => {
		if (!bubble || frame) return;
		frame = requestAnimationFrame(() => {
			frame = 0;
			if (bubble) position();
		});
	};
	window.addEventListener("scroll", follow, { capture: true, passive: true });
	window.addEventListener("resize", follow, { passive: true });

	const refresh = async () => {
		const settings = await readSettings();
		enabled =
			settings.selectionButton && !settings.disabledSites.includes(site);
		if (!enabled) hide();
	};
	chrome.storage.local.onChanged.addListener(() => void refresh());
	void refresh();
};
