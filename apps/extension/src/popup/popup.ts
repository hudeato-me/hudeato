import type { WordListItem, WordLookupResponse } from "@hudeato/schema";
import { ApiError, createApiClient } from "../background/api";
import type { PeekResult } from "../content/selection";
import {
	SLIP_PORT,
	type Capture,
	type SlipCommand,
	type SlipEvent,
} from "../lib/messages";
import { readSettings, withSite, writeSettings } from "../lib/settings";
import type { SlipSet } from "../lib/state";
import { normalizeWord } from "../lib/text";
import { createWebUrls } from "../lib/urls";
import { createSwitch } from "../ui/controls";
import { chevronIcon, h, inkStroke, openIcon } from "../ui/dom";
import { createSelectionSetting } from "../ui/selection-setting";
import { createSlip, type SlipView } from "../ui/slip";
import { slipCss } from "../ui/styles";

// ツールバーから開く小さな画面。書いて集める、最近の言葉を見る、設定を切り替える。

const POPUP_JOB_KEY = "popupJob";
const LOOKUP_DELAY_MS = 250;
const RECENT_COUNT = 5;

const sheet = new CSSStyleSheet();
sheet.replaceSync(slipCss);
document.adoptedStyleSheets = [sheet];

const webUrls = createWebUrls(__WEB_ORIGIN__);
const api = createApiClient({ origin: __API_ORIGIN__ });

const openTab = async (url: string) => {
	await chrome.tabs.create({ url });
	window.close();
};

// ---- 画面の骨組み -----------------------------------------------------------

const openWeb = h(
	"button",
	{ type: "button", class: "button" },
	"web で開く",
	openIcon(),
);
openWeb.addEventListener("click", () => void openTab(webUrls.home));

const input = h("input", {
	type: "text",
	"aria-label": "集める言葉",
	placeholder: "出会った言葉を書く",
	autocomplete: "off",
	spellcheck: "false",
	maxlength: "200",
});
const submit = h(
	"button",
	{ type: "submit", class: "button primary", disabled: "" },
	"集める",
);
const select = h("select", { "aria-label": "集める先のセット" });
const target = h(
	"div",
	{ class: "target" },
	"集める先",
	h("label", { class: "set" }, select, chevronIcon()),
);
const hint = h("p", { class: "hint", "aria-live": "polite" });
const form = h(
	"form",
	{},
	h("div", { class: "compose" }, input, submit),
	target,
	hint,
);
const result = h("div", { class: "result" });
const recentList = h("ul", { class: "recent" });
const recent = h(
	"section",
	{},
	h("h2", { class: "section-title" }, "最近集めた言葉"),
	recentList,
);
const panel = h("div", { class: "panel" });
const main = h("main", {}, form, result, recent);

const siteSwitch = createSwitch("このサイトでも出す");
const shortcut = h("p", { class: "shortcut" });
const selectionSetting = createSelectionSetting(() => void renderSiteSwitch());
const settingsArea = h(
	"div",
	{ class: "settings" },
	selectionSetting.element,
	siteSwitch.element,
	shortcut,
);

document.body.append(
	h(
		"header",
		{ class: "bar" },
		h("span", { class: "brand" }, inkStroke("mark"), "hudeato"),
		openWeb,
	),
	panel,
	main,
	settingsArea,
);
panel.hidden = true;
result.hidden = true;
hint.hidden = true;

// ---- 設定 -------------------------------------------------------------------

let activeTab: chrome.tabs.Tab | undefined;

const activeSite = (): string | null => {
	if (!activeTab?.url) return null;
	const url = new URL(activeTab.url);
	const isPage = url.protocol === "http:" || url.protocol === "https:";
	return isPage && url.origin !== __WEB_ORIGIN__ ? url.hostname : null;
};

async function renderSiteSwitch() {
	const site = activeSite();
	siteSwitch.element.hidden = !site || !selectionSetting.isOn();
	if (!site) return;
	const { disabledSites } = await readSettings();
	siteSwitch.title.textContent = `${site} でも出す`;
	siteSwitch.input.checked = !disabledSites.includes(site);
}

siteSwitch.element.hidden = true;
siteSwitch.input.addEventListener("change", async () => {
	const site = activeSite();
	if (!site) return;
	const { disabledSites } = await readSettings();
	await writeSettings({
		disabledSites: withSite(disabledSites, site, !siteSwitch.input.checked),
	});
});

const renderShortcut = async () => {
	const commands = await chrome.commands.getAll();
	const keys = commands.find(({ name }) => name === "collect-selection")?.shortcut;
	shortcut.replaceChildren(
		...(keys
			? [h("kbd", {}, keys), " で、選んだ言葉を集めます"]
			: ["右クリックの「集める」からも集められます"]),
	);
};

// ---- 集める -----------------------------------------------------------------

let view: SlipView | null = null;
let port: chrome.runtime.Port | null = null;
let selectedSetId: string | null = null;
/** ページで選んでいた言葉と、その文脈 */
let fromPage: Capture | null = null;
let lastPhase = "";

const showSlip = (first: SlipCommand) => {
	port?.disconnect();
	view?.element.remove();
	view = createSlip({
		variant: "inline",
		send: (command) => port?.postMessage(command),
	});
	result.append(view.element);
	result.hidden = false;
	document.body.classList.add("has-result");

	const slip = view;
	let started = false;
	lastPhase = "";
	port = chrome.runtime.connect({ name: SLIP_PORT });
	port.onMessage.addListener((event: SlipEvent) => {
		if (event.type === "gone") {
			slip.element.remove();
			result.hidden = true;
			return;
		}
		const { state } = event;
		slip.update(state);
		if (!started) {
			started = true;
			slip.enter(null, true);
		}
		if (state.setId) select.value = selectedSetId = state.setId;
		if (state.phase !== lastPhase) {
			lastPhase = state.phase;
			if (["collected", "already", "removed"].includes(state.phase)) {
				void loadRecent();
			}
		}
	});
	port.postMessage(first);
};

const renderHint = (
	text: string,
	found: WordLookupResponse | null,
	pageSelection: boolean,
) => {
	const meaning = found?.suggestion?.[0]?.meaning;
	let message = "";
	if (found?.existing) message = "もう集めた言葉です。";
	else if (meaning) message = meaning;
	else if (pageSelection && text) message = "このページで選んだ言葉です。";
	hint.textContent = message;
	hint.hidden = !message;
	submit.textContent = found?.existing ? "意味を見る" : "集める";
};

let lookupTimer: ReturnType<typeof setTimeout> | undefined;

const lookupInput = () => {
	clearTimeout(lookupTimer);
	const text = normalizeWord(input.value);
	const isFromPage = fromPage !== null && text === fromPage.text;
	submit.disabled = !text;
	renderHint(text, null, isFromPage);
	if (!text || !selectedSetId) return;
	const setId = selectedSetId;
	lookupTimer = setTimeout(async () => {
		const found = await api.lookup(setId, text).catch(() => null);
		// 待つ間に入力が進んでいたら捨てる
		if (normalizeWord(input.value) !== text) return;
		renderHint(text, found, isFromPage);
	}, LOOKUP_DELAY_MS);
};

input.addEventListener("input", lookupInput);

form.addEventListener("submit", (event) => {
	event.preventDefault();
	const text = normalizeWord(input.value);
	if (!text) return;
	showSlip({
		type: "start",
		capture: {
			text,
			sentence: fromPage?.text === text ? fromPage.sentence : null,
		},
	});
	// 続けて次の言葉を書けるようにする
	input.value = "";
	fromPage = null;
	lookupInput();
	input.focus();
});

select.addEventListener("change", async () => {
	selectedSetId = select.value;
	if (view?.element.isConnected && port) {
		port.postMessage({
			type: "switchSet",
			setId: select.value,
		} satisfies SlipCommand);
	}
	await writeSettings({ selectedSetId: select.value });
	await loadRecent();
	lookupInput();
});

// ---- 一覧と案内 -------------------------------------------------------------

const recentRow = (word: WordListItem) => {
	const button = h(
		"button",
		{ type: "button", class: "button-row" },
		h("span", { class: "recent-word" }, word.text),
		h(
			"span",
			{ class: "recent-meaning" },
			word.meanings.find((meaning) => meaning.meaning)?.meaning ??
				(word.completionStatus === "pending" ? "書いています" : ""),
		),
	);
	button.addEventListener(
		"click",
		() => void openTab(webUrls.list(selectedSetId, word.id)),
	);
	return h("li", {}, button);
};

async function loadRecent() {
	const setId = selectedSetId;
	if (!setId) return;
	try {
		const words = await api.recentWords(setId, RECENT_COUNT);
		if (setId !== selectedSetId) return;
		recentList.replaceChildren(
			...(words.length > 0
				? words.map(recentRow)
				: [h("li", { class: "hint" }, "このセットの最初の言葉を書いてみましょう。")]),
		);
	} catch {
		recentList.replaceChildren(
			h("li", { class: "hint" }, "最近の言葉を読み込めませんでした。"),
		);
	}
}

const showPanel = (
	message: string,
	label: string,
	action: () => void | Promise<void>,
) => {
	const button = h("button", { type: "button", class: "button primary" }, label);
	button.addEventListener("click", () => void action());
	panel.replaceChildren(h("p", { class: "message" }, message), button);
	panel.hidden = false;
	main.hidden = true;
	button.focus();
};

const renderSets = (sets: SlipSet[], wanted: string | null) => {
	select.replaceChildren(
		...sets.map((set) => h("option", { value: set.id }, set.name)),
	);
	selectedSetId = (sets.find((set) => set.id === wanted) ?? sets[0]).id;
	select.value = selectedSetId;
};

const prefillFromPage = async () => {
	if (activeTab?.id === undefined) return;
	try {
		const target = { tabId: activeTab.id, allFrames: true };
		await chrome.scripting.executeScript({ target, files: ["content.js"] });
		const results = await chrome.scripting.executeScript({
			target,
			func: () => globalThis.__hudeato?.peek() ?? null,
		});
		const found = results
			.map(({ result }) => result as PeekResult | null)
			.find((peek) => peek?.text.trim());
		const text = found ? normalizeWord(found.text) : "";
		if (!text || input.value) return;
		fromPage = { text, sentence: found!.sentence };
		input.value = text;
		input.select();
	} catch {
		// 拡張機能のページなど、読み取れないページでは手で書く
	}
};

const load = async () => {
	panel.hidden = true;
	main.hidden = false;
	recentList.replaceChildren(
		...Array.from({ length: 3 }, () => h("li", { class: "placeholder" })),
	);
	input.focus();

	const settings = await readSettings();
	try {
		const sets = await api.listSets();
		if (sets.length === 0) {
			showPanel(
				"言葉を入れるセットがまだありません。web で作ると、ここから集められます。",
				"web でセットを作る",
				() => openTab(webUrls.home),
			);
			return;
		}
		renderSets(sets, settings.selectedSetId);
	} catch (error) {
		if (error instanceof ApiError && error.kind === "unauthorized") {
			showPanel(
				"ログインすると、出会った言葉をそのまま集められます。",
				"ログインする",
				() => openTab(webUrls.login),
			);
			return;
		}
		showPanel(
			error instanceof ApiError && error.kind === "offline"
				? "インターネットにつながっていないようです。"
				: "読み込めませんでした。少し待って、もう一度お試しください。",
			"もう一度",
			load,
		);
		return;
	}

	const key = (await chrome.storage.session.get(POPUP_JOB_KEY))[POPUP_JOB_KEY];
	if (typeof key === "string") {
		await chrome.storage.session.remove(POPUP_JOB_KEY);
		showSlip({ type: "attach", jobId: key });
	} else {
		await prefillFromPage();
	}
	lookupInput();
	await loadRecent();
};

void chrome.action.setBadgeText({ text: "" });
void (async () => {
	[activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
	void renderSiteSwitch();
	void renderShortcut();
	await load();
})();
