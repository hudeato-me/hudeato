import { OPEN_MESSAGE, type PageMessage } from "../lib/messages";
import { startBubble } from "./bubble";
import { peekSelection, type PeekResult } from "./selection";
import { showSlip } from "./slip-controller";

// ページに差し込むスクリプトの入口。メニューや近道から何度も差し込まれる。

declare global {
	var __hudeato:
		| { peek: () => PeekResult | null; alive: () => boolean }
		| undefined;
}

const start = () => {
	globalThis.__hudeato = {
		peek: peekSelection,
		// 拡張機能を入れ直すと、前に差し込んだ分は通信できなくなる
		alive: () => Boolean(chrome.runtime?.id),
	};

	chrome.runtime.onMessage.addListener(
		(message: PageMessage, sender, respond) => {
			if (sender.id !== chrome.runtime.id || message?.type !== OPEN_MESSAGE) {
				return;
			}
			showSlip(message);
			respond(true);
		},
	);

	// アプリの中には、アプリ自身の「集める」がある
	if (location.origin !== __WEB_ORIGIN__) startBubble();
};

if (document.documentElement instanceof HTMLElement && !globalThis.__hudeato?.alive()) {
	start();
}
