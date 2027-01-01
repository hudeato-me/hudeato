// manifest.json の中身。権限はここだけで決める。

// 一致パターンにポートは書けないので、ホストまでにする
const patternOf = (origin) => {
	const { protocol, hostname } = new URL(origin);
	return `${protocol}//${hostname}/*`;
};

const ALL_SITES = ["http://*/*", "https://*/*"];

const ICONS = {
	16: "icons/icon-16.png",
	32: "icons/icon-32.png",
	48: "icons/icon-48.png",
	128: "icons/icon-128.png",
};

/**
 * @param {{ version: string, webOrigin: string, apiOrigin: string, grantAllSites?: boolean }} options
 * grantAllSites は画面の検証用。許可の確認画面を操作できないので、最初から許可しておく。
 */
export const createManifest = ({
	version,
	webOrigin,
	apiOrigin,
	grantAllSites = false,
}) => {
	const own = [...new Set([patternOf(webOrigin), patternOf(apiOrigin)])];
	return {
		manifest_version: 3,
		name: "hudeato — 言葉を集める",
		short_name: "hudeato",
		description:
			"ページで出会った言葉を選んで集める。意味は AI がその場で書き、出会った一文とページも一緒に残ります。",
		version,
		minimum_chrome_version: "116",
		icons: ICONS,
		action: {
			default_title: "言葉を集める",
			default_popup: "popup.html",
			default_icon: ICONS,
		},
		background: { service_worker: "background.js", type: "module" },
		options_ui: { page: "options.html", open_in_tab: true },
		commands: {
			"collect-selection": {
				suggested_key: { default: "Alt+Shift+H" },
				description: "選んだ言葉を集める",
			},
		},
		permissions: ["activeTab", "contextMenus", "storage", "scripting"],
		host_permissions: grantAllSites ? [...own, ...ALL_SITES] : own,
		...(grantAllSites ? {} : { optional_host_permissions: ALL_SITES }),
		content_security_policy: {
			extension_pages: "script-src 'self'; object-src 'none'",
		},
	};
};
