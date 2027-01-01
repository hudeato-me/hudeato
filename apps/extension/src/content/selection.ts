import type { Rect } from "../lib/messages";
import { extractSentence } from "../lib/context";

// ページで選ばれている文字と、その一文・位置を読み取る。

export interface Selected {
	text: string;
	sentence: string | null;
	/** 選んだ文字の位置（このフレームの表示領域が基準） */
	rects: () => { bounds: Rect; last: Rect } | null;
	/** 入力欄や編集できる場所の中かどうか */
	editable: boolean;
	/** 選んだ場所を含む要素 */
	element: Element;
}

export interface PeekResult {
	text: string;
	sentence: string | null;
	anchor: Rect | null;
	renderHere: boolean;
	focused: boolean;
}

// 1つのまとまりの文章とみなす要素
const BLOCK_SELECTOR =
	"address,article,aside,blockquote,body,caption,dd,details,dialog,div,dl,dt,fieldset,figcaption,figure,footer,h1,h2,h3,h4,h5,h6,header,li,main,nav,ol,p,pre,section,summary,table,td,th,tr,ul";
const SKIPPED_SELECTOR = "script,style,noscript,template,rt,rp,select,textarea";
// 大きなブロックでは、選んだ場所の前後だけを読む
const CONTEXT_WINDOW = 1000;

// 紙片を中に出せるフレームの最小の大きさ
const MIN_FRAME_WIDTH = 360;
const MIN_FRAME_HEIGHT = 460;

const toRect = ({ left, top, width, height }: DOMRect): Rect => ({
	left,
	top,
	width,
	height,
});

const localeOf = (element: Element) =>
	element.closest("[lang]")?.getAttribute("lang") ?? "ja";

const windowAround = (text: string, start: number, end: number) => {
	const from = Math.max(0, start - CONTEXT_WINDOW);
	return {
		text: text.slice(from, end + CONTEXT_WINDOW),
		range: { start: start - from, end: end - from },
	};
};

// ブロックの本文を組み立てて、選んだ範囲がその何文字目かを調べる
const sentenceAround = (range: Range): string | null => {
	const ancestor = range.commonAncestorContainer;
	const element =
		ancestor instanceof Element ? ancestor : ancestor.parentElement;
	const block = element?.closest(BLOCK_SELECTOR);
	if (!element || !block) return null;
	const keepsFormatting = Boolean(element.closest("pre"));

	let text = "";
	let start = -1;
	let end = -1;
	const walker = document.createTreeWalker(
		block,
		NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
		(node) =>
			node instanceof Element && node.matches(SKIPPED_SELECTOR)
				? NodeFilter.FILTER_REJECT
				: NodeFilter.FILTER_ACCEPT,
	);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (node instanceof Element) {
			if (node.tagName === "BR" || node.matches(BLOCK_SELECTOR)) text += "\n";
			continue;
		}
		const value = node.nodeValue ?? "";
		if (range.intersectsNode(node)) {
			if (start < 0) {
				start =
					text.length + (node === range.startContainer ? range.startOffset : 0);
			}
			end =
				text.length +
				(node === range.endContainer ? range.endOffset : value.length);
		}
		text += keepsFormatting ? value : value.replace(/\s/gu, " ");
	}
	if (start < 0) return null;
	const around = windowAround(text, start, end);
	return extractSentence(around.text, around.range, {
		locale: localeOf(element),
		keepNewlines: true,
	});
};

// 振り仮名を含む選択では、読みを除いた文字にする
const selectedText = (selection: Selection, range: Range): string => {
	const fragment = range.cloneContents();
	const readings = fragment.querySelectorAll("rt,rp");
	if (readings.length === 0) return selection.toString();
	for (const reading of readings) reading.remove();
	return fragment.textContent ?? "";
};

const isTextField = (
	element: Element | null,
): element is HTMLInputElement | HTMLTextAreaElement =>
	element instanceof HTMLTextAreaElement ||
	element instanceof HTMLInputElement;

const deepActiveElement = (): Element | null => {
	let active = document.activeElement;
	while (active?.shadowRoot?.activeElement) {
		active = active.shadowRoot.activeElement;
	}
	return active;
};

const readField = (
	field: HTMLInputElement | HTMLTextAreaElement,
): Selected | null => {
	// パスワードは読み取らない
	if (field instanceof HTMLInputElement && field.type === "password") {
		return null;
	}
	const { selectionStart, selectionEnd, value } = field;
	if (selectionStart === null || selectionEnd === null) return null;
	if (selectionStart === selectionEnd) return null;
	const around = windowAround(value, selectionStart, selectionEnd);
	return {
		text: value.slice(selectionStart, selectionEnd),
		sentence: extractSentence(around.text, around.range, {
			locale: localeOf(field),
			keepNewlines: true,
		}),
		// 入力欄の中の文字の位置は取れないので、欄そのものを基準にする
		rects: () => {
			const bounds = toRect(field.getBoundingClientRect());
			return { bounds, last: bounds };
		},
		editable: true,
		element: field,
	};
};

export const readSelection = (): Selected | null => {
	const active = deepActiveElement();
	if (isTextField(active)) {
		const selected = readField(active);
		if (selected || active.type === "password") return selected;
	}
	// ページの部品の中（shadow DOM）の選択は、その部品から読む
	const host = document.activeElement?.shadowRoot as
		| (ShadowRoot & { getSelection?: () => Selection | null })
		| null
		| undefined;
	const selection = host?.getSelection?.() ?? window.getSelection();
	if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
		return null;
	}
	const range = selection.getRangeAt(0).cloneRange();
	const text = selectedText(selection, range);
	const container = range.commonAncestorContainer;
	const element =
		container instanceof Element ? container : container.parentElement;
	if (!text.trim() || !element) return null;
	return {
		text,
		sentence: sentenceAround(range),
		rects: () => {
			const all = [...range.getClientRects()].filter((rect) => rect.width > 0);
			if (all.length === 0) return null;
			return {
				bounds: toRect(range.getBoundingClientRect()),
				last: toRect(all[all.length - 1]),
			};
		},
		editable: element instanceof HTMLElement && element.isContentEditable,
		element,
	};
};

/** このフレームに紙片を出せるかどうか。 */
export const canRenderHere = (): boolean =>
	window === window.top ||
	(window.innerWidth >= MIN_FRAME_WIDTH &&
		window.innerHeight >= MIN_FRAME_HEIGHT);

// 同じサイトのフレームなら、ページ全体での位置に直せる
const toTopRect = (rect: Rect): Rect | null => {
	let { left, top } = rect;
	let current: Window = window;
	try {
		while (current !== current.top) {
			const frame = current.frameElement;
			if (!frame) return null;
			const box = frame.getBoundingClientRect();
			left += box.left + frame.clientLeft;
			top += box.top + frame.clientTop;
			current = current.parent;
		}
	} catch {
		return null;
	}
	return { ...rect, left, top };
};

/** 紙片を出す基準の位置。出す側のフレームが基準になる。 */
export const anchorFor = (selected: Selected): Rect | null => {
	const rect = selected.rects()?.bounds;
	if (!rect) return null;
	return canRenderHere() ? rect : toTopRect(rect);
};

export const peekSelection = (): PeekResult | null => {
	const selected = readSelection();
	if (!selected) return null;
	return {
		text: selected.text,
		sentence: selected.sentence,
		anchor: anchorFor(selected),
		renderHere: canRenderHere(),
		focused: document.hasFocus(),
	};
};
