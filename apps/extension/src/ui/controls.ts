import { h } from "./dom";

/** 入/切のスイッチ。行全体が押せる。 */
export const createSwitch = (label: string, description?: string) => {
	const input = h("input", { type: "checkbox", role: "switch" });
	const title = h("span", { class: "switch-label" }, label);
	const element = h(
		"label",
		{ class: "switch" },
		h(
			"span",
			{ class: "switch-text" },
			title,
			description && h("span", { class: "switch-description" }, description),
		),
		input,
		h("span", { class: "switch-track", "aria-hidden": "true" }),
	);
	return { element, input, title };
};
