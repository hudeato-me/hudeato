import { buildSource } from "../lib/context";
import {
	OPEN_MESSAGE,
	SLIP_PORT,
	type Capture,
	type PageMessage,
	type Rect,
	type SlipCommand,
} from "../lib/messages";
import { readSettings, withSite, writeSettings } from "../lib/settings";
import { normalizeWord } from "../lib/text";
import { createWebUrls, isSignedInPage } from "../lib/urls";
import type { PeekResult } from "../content/selection";
import { createApiClient } from "./api";
import { createJobs } from "./jobs";
import { syncSelectionScript } from "./selection-script";
import { isOwnSender, parseContentMessage, parseSlipCommand } from "./validate";

const MENU_ID = "hudeato-collect";
const COMMAND_ID = "collect-selection";
const LOGIN_KEY = "login";
const POPUP_JOB_KEY = "popupJob";

const webUrls = createWebUrls(__WEB_ORIGIN__);
const api = createApiClient({ origin: __API_ORIGIN__ });

// ---- 紙片を出せないページ向けの知らせ -----------------------------------

const showBadge = async (text: string) => {
	await chrome.action.setBadgeBackgroundColor({ color: "#1d1c1a" });
	await chrome.action.setBadgeTextColor({ color: "#fcfbf8" });
	await chrome.action.setBadgeText({ text });
};

const jobs = createJobs({
	api,
	onUnwatched: () => void showBadge("✓"),
});

// ---- 集める ---------------------------------------------------------------

interface CollectRequest {
	tab: chrome.tabs.Tab | undefined;
	capture: Capture;
	/** 言葉を選んだフレーム */
	frameId: number;
	anchor: Rect | null;
	renderHere: boolean;
	frameUrl?: string;
	/** キーボードから呼んだ */
	fromKeyboard?: boolean;
}

const injectContent = async (tabId: number, frameId: number) => {
	try {
		await chrome.scripting.executeScript({
			target: { tabId, frameIds: [frameId] },
			files: ["content.js"],
		});
		return true;
	} catch {
		return false;
	}
};

const openSlip = async (
	tabId: number,
	frameId: number,
	message: PageMessage,
) => {
	try {
		await chrome.tabs.sendMessage(tabId, message, { frameId });
		return true;
	} catch {
		return false;
	}
};

const collect = async (request: CollectRequest) => {
	const word = normalizeWord(request.capture.text);
	if (!word) return;
	const { tab } = request;
	const tabId = tab?.id ?? null;
	const pageUrl = tab?.url ?? request.frameUrl;
	const source = buildSource({
		word,
		sentence: request.capture.sentence,
		title: tab?.title,
		url: pageUrl,
	});

	// 小さなフレームの中では紙片が切れるので、ページ全体のほうに出す
	const intendedFrameId = request.renderHere ? request.frameId : 0;
	let frameId = intendedFrameId;
	let canRender = tabId !== null && (await injectContent(tabId, frameId));
	if (!canRender && tabId !== null && frameId !== request.frameId) {
		frameId = request.frameId;
		canRender = await injectContent(tabId, frameId);
	}

	const entry = jobs.create(
		{ text: word, sentence: request.capture.sentence },
		source,
		source ? (tab?.title ?? null) : null,
		{ tabId: canRender ? tabId : null, frameId },
	);
	const jobId = entry.job.state.jobId;
	void entry.job.start();

	const shown =
		canRender &&
		(await openSlip(tabId!, frameId, {
			type: OPEN_MESSAGE,
			jobId,
			state: entry.job.state,
			anchor: frameId === intendedFrameId ? request.anchor : null,
			instant: Boolean(request.fromKeyboard),
		}));
	if (!shown) await showInPopup(jobId);
};

// 拡張機能のページや PDF ビューアなど、ページに何も出せないときはポップアップで見せる
const showInPopup = async (jobId: string) => {
	await chrome.storage.session.set({ [POPUP_JOB_KEY]: jobId });
	try {
		await chrome.action.openPopup();
	} catch {
		await showBadge("✓");
	}
};

const peekFrames = async (
	tabId: number,
	target: { frameIds: number[] } | { allFrames: true },
) => {
	const injection = { tabId, ...target };
	await chrome.scripting.executeScript({
		target: injection,
		files: ["content.js"],
	});
	const results = await chrome.scripting.executeScript({
		target: injection,
		func: () => globalThis.__hudeato?.peek() ?? null,
	});
	return results.map(({ frameId, result }) => ({
		frameId,
		peek: (result ?? null) as PeekResult | null,
	}));
};

// clicked が無いのは、キーボードの近道から呼んだとき
const collectFromTab = async (
	tab: chrome.tabs.Tab,
	clicked?: { frameId: number; selectionText?: string; frameUrl?: string },
) => {
	const tabId = tab.id!;
	let frames: Awaited<ReturnType<typeof peekFrames>> = [];
	try {
		frames = await peekFrames(
			tabId,
			clicked ? { frameIds: [clicked.frameId] } : { allFrames: true },
		);
	} catch {
		// 読み取れないフレーム（別サイトの埋め込みなど）は、メニューが渡す文字だけで集める
	}
	const selected = frames.filter((frame) => frame.peek?.text);
	const found =
		selected.find((frame) => frame.peek!.focused) ?? selected[0] ?? null;
	const text = found?.peek!.text ?? clicked?.selectionText ?? "";

	if (!text.trim()) {
		// 何も選んでいなければ、そのまま書いて集められるようにする
		await chrome.action.openPopup().catch(() => {});
		return;
	}
	await collect({
		tab,
		capture: { text, sentence: found?.peek!.sentence ?? null },
		frameId: found?.frameId ?? clicked?.frameId ?? 0,
		anchor: found?.peek!.anchor ?? null,
		renderHere: found?.peek!.renderHere ?? false,
		frameUrl: clicked?.frameUrl,
		fromKeyboard: !clicked,
	});
};

// ---- ログインから戻って続ける ---------------------------------------------

interface PendingLogin {
	jobId: string;
	loginTabId: number;
}

const readPendingLogin = async (): Promise<PendingLogin | null> =>
	((await chrome.storage.session.get(LOGIN_KEY))[LOGIN_KEY] as
		| PendingLogin
		| undefined) ?? null;

const openLogin = async (jobId: string, opener?: chrome.tabs.Tab) => {
	const entry = await jobs.find(jobId);
	if (!entry) return;
	const tab = await chrome.tabs.create({
		url: entry.job.state.phase === "noSet" ? webUrls.home : webUrls.login,
		...(opener?.id !== undefined
			? { openerTabId: opener.id, index: opener.index + 1 }
			: {}),
	});
	const pending: PendingLogin = { jobId, loginTabId: tab.id! };
	await chrome.storage.session.set({ [LOGIN_KEY]: pending });
};

let resuming = false;

const resumeAfterLogin = async (tabId: number) => {
	const pending = await readPendingLogin();
	if (!pending || resuming) return;
	resuming = true;
	try {
		// ログインできていても、最初のセットができるまでは待つ
		const sets = await api.listSets().catch(() => []);
		if (sets.length === 0) return;
		await chrome.storage.session.remove(LOGIN_KEY);
		const entry = await jobs.find(pending.jobId);
		if (!entry) return;
		void entry.job.retry();

		if (entry.tabId === null) return;
		// 自分で開いたログインのタブは閉じて、言葉を選んだページに戻す
		if (tabId === pending.loginTabId) {
			await chrome.tabs.update(entry.tabId, { active: true });
			await chrome.tabs.remove(tabId);
		}
		await openSlip(entry.tabId, entry.frameId, {
			type: OPEN_MESSAGE,
			jobId: pending.jobId,
			state: entry.job.state,
			anchor: null,
			instant: false,
		});
	} catch (error) {
		// 元のタブが閉じられていても、言葉は集まっている
		console.warn("hudeato: could not return to the page", error);
	} finally {
		resuming = false;
	}
};

chrome.tabs.onUpdated.addListener((tabId, changes, tab) => {
	if (!changes.url && changes.status !== "complete") return;
	if (!tab.url || !isSignedInPage(__WEB_ORIGIN__, tab.url)) return;
	void resumeAfterLogin(tabId);
});

// ---- 紙片とのやりとり -----------------------------------------------------

const openWebPage = (
	page: "home" | "word" | "plans",
	state: { setId: string | null; wordId: string | null },
	opener?: chrome.tabs.Tab,
) => {
	const url =
		page === "word"
			? webUrls.list(state.setId, state.wordId)
			: page === "plans"
				? webUrls.plans
				: webUrls.home;
	return chrome.tabs.create({
		url,
		...(opener ? { index: opener.index + 1 } : {}),
	});
};

chrome.runtime.onConnect.addListener((port) => {
	const { sender } = port;
	if (port.name !== SLIP_PORT || !sender || !isOwnSender(sender)) {
		port.disconnect();
		return;
	}
	// 「集める」の開始は、ポップアップなど拡張機能自身の画面だけが頼める
	const isExtensionPage = sender.url?.startsWith(chrome.runtime.getURL(""));
	let jobId: string | null = null;

	const handle = async (command: SlipCommand) => {
		if (command.type === "attach") {
			// 記録を読み戻している間に続きの操作（取り消しなど）が届くので、先に覚える
			jobId = command.jobId;
			const entry = await jobs.find(command.jobId);
			if (!entry) return jobs.gone(port);
			jobs.watch(entry, port);
			if (!entry.job.isBusy) void entry.job.recover();
			return;
		}
		if (command.type === "start") {
			if (!isExtensionPage) return;
			const word = normalizeWord(command.capture.text);
			if (!word) return;
			const [tab] = await chrome.tabs.query({
				active: true,
				currentWindow: true,
			});
			// ページの文脈は、そのページから選んだ言葉にだけ残す
			const source = command.capture.sentence
				? buildSource({
						word,
						sentence: command.capture.sentence,
						title: tab?.title,
						url: tab?.url,
					})
				: null;
			const entry = jobs.create(
				{ text: word, sentence: command.capture.sentence },
				source,
				source ? (tab?.title ?? null) : null,
				{ tabId: null, frameId: 0 },
			);
			jobId = entry.job.state.jobId;
			jobs.watch(entry, port);
			void entry.job.start();
			return;
		}

		if (!jobId) return;
		const entry = await jobs.find(jobId);
		if (!entry) return jobs.gone(port);
		const { job } = entry;
		switch (command.type) {
			case "undo":
				return job.undo();
			case "recollect":
				return job.recollect();
			case "switchSet":
				return job.switchSet(command.setId);
			case "retry":
				return job.retry();
			case "rewrite":
				return job.rewrite();
			case "login":
				return openLogin(jobId, sender.tab);
			case "openWeb":
				await openWebPage(
					command.page,
					{
						setId: job.record.wordSetId ?? job.state.setId,
						wordId: job.state.wordId,
					},
					sender.tab,
				);
				return;
			case "close": {
				const pending = await readPendingLogin();
				if (pending?.jobId === jobId) {
					await chrome.storage.session.remove(LOGIN_KEY);
				}
				return;
			}
		}
	};

	port.onMessage.addListener((message) => {
		const command = parseSlipCommand(message);
		if (!command) return;
		handle(command).catch((error) =>
			console.warn("hudeato: command failed", error),
		);
	});
});

chrome.runtime.onMessage.addListener((raw, sender) => {
	if (!isOwnSender(sender) || !sender.tab) return;
	const message = parseContentMessage(raw);
	if (!message) return;

	if (message.type === "disableSite") {
		void readSettings().then((settings) =>
			writeSettings({
				disabledSites: withSite(settings.disabledSites, message.site, true),
			}),
		);
		return;
	}
	void collect({
		tab: sender.tab,
		capture: message.capture,
		frameId: sender.frameId ?? 0,
		anchor: message.anchor,
		renderHere: message.renderHere,
		frameUrl: sender.url,
	});
});

// ---- 入口 -------------------------------------------------------------------

chrome.contextMenus.onClicked.addListener((info, tab) => {
	if (info.menuItemId !== MENU_ID || !tab?.id) return;
	void collectFromTab(tab, {
		frameId: info.frameId ?? 0,
		selectionText: info.selectionText,
		frameUrl: info.frameUrl ?? info.pageUrl,
	});
});

chrome.commands.onCommand.addListener((command, tab) => {
	if (command !== COMMAND_ID || !tab?.id) return;
	void collectFromTab(tab);
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
	chrome.contextMenus.removeAll(() => {
		chrome.contextMenus.create({
			id: MENU_ID,
			title: "「%s」を集める",
			contexts: ["selection"],
		});
	});
	void syncSelectionScript();
	if (reason === "install") void chrome.runtime.openOptionsPage();
});

chrome.runtime.onStartup.addListener(() => void syncSelectionScript());
chrome.permissions.onAdded.addListener(() => void syncSelectionScript());
chrome.permissions.onRemoved.addListener(() => void syncSelectionScript());
chrome.storage.local.onChanged.addListener((changes) => {
	if (changes.selectionButton) void syncSelectionScript();
});
