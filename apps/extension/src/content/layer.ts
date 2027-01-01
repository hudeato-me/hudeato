import { floatingCss, slipCss, tokensCss } from "../ui/styles";

// ページの CSS と混ざらない描画の層。中身は shadow DOM に入れ、最前面に置く。

const HOST_TAG = "hudeato-layer";

// ページのスタイルに負けないよう、器の見た目はインラインの !important で決める
const HOST_STYLE: Record<string, string> = {
	all: "initial",
	position: "fixed",
	inset: "0 auto auto 0",
	width: "0",
	height: "0",
	margin: "0",
	padding: "0",
	border: "0",
	background: "transparent",
	overflow: "visible",
	"z-index": "2147483647",
	"pointer-events": "none",
};

export interface Layer {
	host: HTMLElement;
	root: HTMLElement;
	/** 最前面に出し直す。selected の場所がモーダルの中なら、その中に置く。 */
	raise(near?: Element | null): void;
}

let layer: Layer | null = null;

export const getLayer = (): Layer => {
	if (layer) return layer;

	// 拡張機能を入れ直したときに残った、以前の器は片付ける
	document.querySelectorAll(HOST_TAG).forEach((old) => old.remove());

	const host = document.createElement(HOST_TAG);
	for (const [property, value] of Object.entries(HOST_STYLE)) {
		host.style.setProperty(property, value, "important");
	}
	host.setAttribute("popover", "manual");
	// 閉じた shadow root にして、ページのスクリプトから中の言葉やセット名を読めないようにする
	const shadow = host.attachShadow({
		mode: __OPEN_SHADOW__ ? "open" : "closed",
	});

	// <style> はページの CSP に止められることがあるので、組み立てたシートを使う
	const sheet = new CSSStyleSheet();
	sheet.replaceSync(`${tokensCss(".root")}${slipCss}${floatingCss}`);
	shadow.adoptedStyleSheets = [sheet];

	const root = document.createElement("div");
	root.className = "root";
	root.setAttribute("lang", "ja");
	root.setAttribute("dir", "ltr");
	shadow.append(root);

	layer = {
		host,
		root,
		raise(near) {
			const parent =
				near?.closest("dialog:modal") ?? document.documentElement;
			if (host.parentNode !== parent) parent.append(host);
			try {
				if (host.matches(":popover-open")) host.hidePopover();
				host.showPopover();
			} catch {
				// popover が使えなくても z-index で手前に出る
			}
		},
	};
	return layer;
};
