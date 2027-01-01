// 小さな DOM の組み立て。文字列は必ず textContent として入れる。

type Child = Node | string | null | undefined | false;

export const h = <K extends keyof HTMLElementTagNameMap>(
	tag: K,
	attributes: Record<string, string> = {},
	...children: Child[]
): HTMLElementTagNameMap[K] => {
	const element = document.createElement(tag);
	for (const [name, value] of Object.entries(attributes)) {
		element.setAttribute(name, value);
	}
	for (const child of children) {
		if (child) element.append(child);
	}
	return element;
};

const SVG_NS = "http://www.w3.org/2000/svg";

const svg = (viewBox: string, className: string, paths: Record<string, string>) => {
	const root = document.createElementNS(SVG_NS, "svg");
	root.setAttribute("viewBox", viewBox);
	root.setAttribute("class", className);
	root.setAttribute("aria-hidden", "true");
	root.setAttribute("focusable", "false");
	const path = document.createElementNS(SVG_NS, "path");
	for (const [name, value] of Object.entries(paths)) {
		path.setAttribute(name, value);
	}
	root.append(path);
	return root;
};

/** 墨の一画（アプリのアイコンと同じ形）。横に伸ばして下線にも使う。 */
export const inkStroke = (className: string) => {
	const stroke = svg("200 436 646 188", className, {
		d: __INK_PATH__,
		fill: "currentColor",
	});
	stroke.setAttribute("preserveAspectRatio", "none");
	return stroke;
};

const lineIcon = (d: string) => () =>
	svg("0 0 24 24", "icon", {
		d,
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.8",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
	});

export const closeIcon = lineIcon("M6 6l12 12M18 6L6 18");
export const moreIcon = () => {
	const icon = lineIcon("M5.5 12h.01M12 12h.01M18.5 12h.01")();
	// 点は線より太くしないと見えない
	icon.querySelector("path")!.setAttribute("stroke-width", "2.6");
	return icon;
};
export const openIcon = lineIcon("M8 16L17 7M9.5 7H17v7.5");
export const chevronIcon = lineIcon("M7 10l5 5 5-5");

export const prefersReducedMotion = (): boolean =>
	window.matchMedia("(prefers-reduced-motion: reduce)").matches;
