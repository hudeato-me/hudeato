import { createApiClient } from "../background/api";
import { readSettings, withSite, writeSettings } from "../lib/settings";
import { createWebUrls } from "../lib/urls";
import { h, inkStroke } from "../ui/dom";
import { createSelectionSetting } from "../ui/selection-setting";
import { slipCss } from "../ui/styles";

// 使い方の案内を兼ねた設定ページ。入れた直後にも開く。

const sheet = new CSSStyleSheet();
sheet.replaceSync(slipCss);
document.adoptedStyleSheets = [sheet];

const webUrls = createWebUrls(__WEB_ORIGIN__);
const api = createApiClient({ origin: __API_ORIGIN__ });

const button = (label: string, action: () => void, primary = false) => {
	const element = h(
		"button",
		{ type: "button", class: primary ? "button primary" : "button" },
		label,
	);
	element.addEventListener("click", action);
	return element;
};

const keys = h("kbd", {}, "Alt+Shift+H");
const sites = h("ul", { class: "sites" });
const sitesArea = h(
	"div",
	{},
	h("p", { class: "switch-description" }, "ボタンを出さないサイト"),
	sites,
);

const renderSites = async () => {
	const { disabledSites } = await readSettings();
	sitesArea.hidden = disabledSites.length === 0;
	sites.replaceChildren(
		...disabledSites.map((site) =>
			h(
				"li",
				{},
				h("span", {}, site),
				button("出すように戻す", () => {
					void readSettings().then((settings) =>
						writeSettings({
							disabledSites: withSite(settings.disabledSites, site, false),
						}),
					);
				}),
			),
		),
	);
};

const way = (title: string, text: Array<Node | string>, ...extra: Node[]) =>
	h("li", {}, h("h2", {}, title), h("p", {}, ...text), ...extra);

// ログインの有無で案内を出し分ける。確かめられないときは、ログインの入口を残す
let signedIn = false;
const account = h("p", {}, "web の hudeato にログインしていれば、そのまま使えます。");
const accountAction = button(
	"ログインする",
	() => {
		void chrome.tabs.create({
			url: signedIn ? webUrls.home : webUrls.login,
		});
	},
	true,
);

const renderAccount = async () => {
	signedIn = await api.listSets().then(
		() => true,
		() => false,
	);
	account.textContent = signedIn
		? "ログイン済みです。このまま集められます。"
		: "web の hudeato にログインしていれば、そのまま使えます。";
	accountAction.textContent = signedIn ? "web を開く" : "ログインする";
	accountAction.classList.toggle("primary", !signedIn);
};

document.body.append(
	h("h1", {}, "出会った言葉は、その場で集める。"),
	inkStroke("title-stroke"),
	h(
		"ul",
		{ class: "ways" },
		way("選んで、右クリック", [
			"ページの言葉を選んで右クリックし、「集める」を押します。意味はその場で書かれ、出会った一文とページも一緒に残ります。",
		]),
		way(
			"選んで、近道のキー",
			["言葉を選んで ", keys, " を押します。何も選んでいなければ、書いて集める画面が開きます。"],
			h(
				"div",
				{ class: "row" },
				button("キーを変える", () => {
					void chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
				}),
			),
		),
		way(
			"選ぶだけで、ボタンを出す",
			["言葉を選ぶと、そばに小さな「集める」が出ます。いつでも切れます。"],
			createSelectionSetting(() => {}).element,
			sitesArea,
		),
		h(
			"li",
			{},
			h("h2", {}, "ログインは web と同じ"),
			account,
			h("div", { class: "row" }, accountAction),
		),
	),
);

void chrome.commands.getAll().then((commands) => {
	const shortcut = commands.find(
		({ name }) => name === "collect-selection",
	)?.shortcut;
	keys.textContent = shortcut || "（未設定）";
});
chrome.storage.local.onChanged.addListener(() => void renderSites());
// ログインして戻ってきたら、表示を改める
document.addEventListener("visibilitychange", () => {
	if (document.visibilityState === "visible") void renderAccount();
});
void renderAccount();
void renderSites();
