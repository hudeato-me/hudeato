// 利用者の設定。ページに差し込むスクリプトからも読むので、依存を持たせない。

export interface Settings {
	/** 選んだ言葉のそばにボタンを出す（全サイトへのアクセス許可が要る） */
	selectionButton: boolean;
	/** ボタンを出さないサイト（ホスト名） */
	disabledSites: string[];
	/** 集める先のセット。null は先頭のセット */
	selectedSetId: string | null;
}

export const DEFAULT_SETTINGS: Settings = {
	selectionButton: false,
	disabledSites: [],
	selectedSetId: null,
};

export const ALL_SITES = ["http://*/*", "https://*/*"];

export const readSettings = async (): Promise<Settings> => {
	const stored = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
	return { ...DEFAULT_SETTINGS, ...(stored as Partial<Settings>) };
};

export const writeSettings = (changes: Partial<Settings>): Promise<void> =>
	chrome.storage.local.set(changes);

export const withSite = (sites: string[], site: string, disabled: boolean) => {
	const others = sites.filter((entry) => entry !== site);
	return disabled ? [...others, site] : others;
};
