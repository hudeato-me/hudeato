import { ALL_SITES, readSettings } from "../lib/settings";

// 「選んだ言葉のそばのボタン」は全サイトで動くため、許可と設定がそろったときだけ登録する。

const SCRIPT_ID = "hudeato-selection";

const sync = async (): Promise<void> => {
	const { selectionButton } = await readSettings();
	const granted = await chrome.permissions.contains({ origins: ALL_SITES });
	const registered = await chrome.scripting.getRegisteredContentScripts({
		ids: [SCRIPT_ID],
	});
	const wanted = selectionButton && granted;

	if (!wanted) {
		if (registered.length > 0) {
			await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
		}
		return;
	}
	if (registered.length > 0) return;

	await chrome.scripting.registerContentScripts([
		{
			id: SCRIPT_ID,
			js: ["content.js"],
			matches: ALL_SITES,
			allFrames: true,
			runAt: "document_idle",
		},
	]);
	// 開いてあるタブでも、読み直さずに使えるようにする
	const tabs = await chrome.tabs.query({ url: ALL_SITES });
	await Promise.allSettled(
		tabs.map((tab) =>
			chrome.scripting.executeScript({
				target: { tabId: tab.id!, allFrames: true },
				files: ["content.js"],
			}),
		),
	);
};

// 設定と許可の変化が続けて届くので、順に処理する
let queue: Promise<void> = Promise.resolve();

export const syncSelectionScript = (): Promise<void> => {
	queue = queue
		.then(sync)
		.catch((error) => console.warn("hudeato: could not sync script", error));
	return queue;
};
