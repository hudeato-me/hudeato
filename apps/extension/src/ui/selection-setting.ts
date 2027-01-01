import { ALL_SITES, readSettings, writeSettings } from "../lib/settings";
import { createSwitch } from "./controls";

/** 「選んだ言葉のそばのボタン」の入/切。入れるときだけ、全サイトの許可を求める。 */
export const createSelectionSetting = (onChange: () => void) => {
	const { element, input } = createSwitch(
		"選んだ言葉のそばにボタンを出す",
		"すべてのサイトを読み取る許可を求めます",
	);

	const refresh = async () => {
		const { selectionButton } = await readSettings();
		input.checked =
			selectionButton &&
			(await chrome.permissions.contains({ origins: ALL_SITES }));
		onChange();
	};

	input.addEventListener("change", async () => {
		if (!input.checked) {
			// 許可は返さない。全サイトの許可を返すと、範囲が重なる hudeato への
			// 必須の許可まで外れて API を呼べなくなる。描画の登録は外すので、ページは読まない
			await writeSettings({ selectionButton: false });
			await refresh();
			return;
		}
		// 許可の確認でポップアップが閉じても設定が残るよう、先に書いておく。
		// 許可の要求は、押した操作の中で待たずに始める必要がある。
		void writeSettings({ selectionButton: true });
		const granted = await chrome.permissions.request({ origins: ALL_SITES });
		if (!granted) await writeSettings({ selectionButton: false });
		await refresh();
	});

	void refresh();
	return { element, isOn: () => input.checked };
};
