import {
	SLIP_PORT,
	type PageMessage,
	type Rect,
	type SlipCommand,
	type SlipEvent,
} from "../lib/messages";
import { isInProgress, type SlipState } from "../lib/state";
import { createSlip, type SlipView } from "../ui/slip";
import { getLayer } from "./layer";

// ページに出す紙片1枚の出し入れと、service worker とのつながり。

const CARD_WIDTH = 320;
const GAP = 10;
const MARGIN = 8;
const EDGE = 16;
// 意味が書き込まれて高くなる分を見込んで、上下どちらに出すかを決める
const EXPECTED_HEIGHT = 300;
const RECONNECT_MS = 300;
const REMOVED_LINGER_MS = 2600;

interface OpenSlip {
	jobId: string;
	view: SlipView;
	frame: HTMLElement;
	state: SlipState;
	port: chrome.runtime.Port | null;
	dispose: () => void;
}

let current: OpenSlip | null = null;

export const openSlipText = (): string | null => current?.state.text ?? null;

const place = (frame: HTMLElement, anchor: Rect | null) => {
	const viewportWidth = document.documentElement.clientWidth;
	const viewportHeight = window.innerHeight;
	const width = Math.min(CARD_WIDTH, viewportWidth - MARGIN * 2);
	const { style } = frame;

	if (!anchor) {
		style.top = `${EDGE}px`;
		style.right = `${EDGE}px`;
		style.maxHeight = `${viewportHeight - EDGE * 2}px`;
		return;
	}
	const left = Math.min(
		Math.max(anchor.left - 18, MARGIN),
		viewportWidth - width - MARGIN,
	);
	style.left = `${left}px`;
	const below = viewportHeight - (anchor.top + anchor.height) - GAP - MARGIN;
	const above = anchor.top - GAP - MARGIN;
	if (below >= EXPECTED_HEIGHT || below >= above) {
		const top = Math.max(anchor.top + anchor.height + GAP, MARGIN);
		style.top = `${Math.min(top, viewportHeight - 160)}px`;
		style.maxHeight = `${viewportHeight - Math.min(top, viewportHeight - 160) - MARGIN}px`;
		return;
	}
	// 上に出すときは下の端を固定して、上へ伸びるようにする
	frame.classList.add("above");
	const bottom = Math.max(viewportHeight - anchor.top + GAP, MARGIN);
	style.bottom = `${bottom}px`;
	style.maxHeight = `${viewportHeight - bottom - MARGIN}px`;
};

const isExtensionAlive = () => Boolean(chrome.runtime?.id);

const connect = (slip: OpenSlip): chrome.runtime.Port | null => {
	if (slip.port) return slip.port;
	if (!isExtensionAlive()) {
		void closeSlip();
		return null;
	}
	const port = chrome.runtime.connect({ name: SLIP_PORT });
	port.onMessage.addListener((event: SlipEvent) => {
		if (current !== slip) return;
		if (event.type === "gone") {
			void closeSlip();
			return;
		}
		if (event.state.jobId === slip.jobId) apply(slip, event.state);
	});
	port.onDisconnect.addListener(() => {
		slip.port = null;
		// 書いている途中で service worker が止まったら、つなぎ直して続きを受け取る
		if (current === slip && isInProgress(slip.state)) {
			setTimeout(() => {
				if (current === slip) connect(slip);
			}, RECONNECT_MS);
		}
	});
	port.postMessage({ type: "attach", jobId: slip.jobId } satisfies SlipCommand);
	slip.port = port;
	return port;
};

const send = (slip: OpenSlip, command: SlipCommand) => {
	connect(slip)?.postMessage(command);
};

let lingerTimer: ReturnType<typeof setTimeout> | undefined;

// 取り消した紙片は、しばらくしたら自分で畳む。触れている間は残す。
const scheduleLinger = (slip: OpenSlip) => {
	clearTimeout(lingerTimer);
	if (slip.state.phase !== "removed") return;
	lingerTimer = setTimeout(() => {
		if (current !== slip || slip.state.phase !== "removed") return;
		const root = slip.frame.getRootNode() as ShadowRoot;
		// マウスで押したボタンに残るフォーカスでは止めない。キーボードで操作中だけ残す
		const focused = root.activeElement;
		const usingKeyboard =
			slip.frame.contains(focused) && focused?.matches(":focus-visible");
		if (slip.frame.matches(":hover") || usingKeyboard) {
			scheduleLinger(slip);
			return;
		}
		void closeSlip("fold");
	}, REMOVED_LINGER_MS);
};

const apply = (slip: OpenSlip, state: SlipState) => {
	const phaseChanged = state.phase !== slip.state.phase;
	slip.state = state;
	slip.view.update(state);
	if (phaseChanged) scheduleLinger(slip);
};

export const closeSlip = async (reason: "dismiss" | "fold" = "dismiss") => {
	const slip = current;
	if (!slip) return;
	current = null;
	clearTimeout(lingerTimer);
	slip.dispose();
	if (slip.port && isExtensionAlive()) {
		slip.port.postMessage({ type: "close" } satisfies SlipCommand);
		slip.port.disconnect();
	}
	await slip.view.leave(reason);
	slip.frame.remove();
};

// 外を押したら畳んでよい状態。ログインや失敗の案内は、押し間違いで消さない
const closesOnOutsidePress = (state: SlipState) =>
	state.phase !== "login" &&
	state.phase !== "noSet" &&
	state.phase !== "failed";

export const showSlip = ({ jobId, state, anchor, instant }: PageMessage) => {
	const layer = getLayer();
	// 同じ言葉の紙片が出ていれば、つなぎ直して今の状態を受け取る
	if (current?.jobId === jobId) {
		current.port?.disconnect();
		current.port = null;
		layer.raise();
		connect(current);
		return;
	}
	void closeSlip();

	const view = createSlip({
		variant: "floating",
		send: (command) => send(slip, command),
		onClose: () => void closeSlip("dismiss"),
	});
	const frame = document.createElement("div");
	frame.className = "floating";
	frame.append(view.element);

	const abort = new AbortController();
	const slip: OpenSlip = {
		jobId,
		view,
		frame,
		state,
		port: null,
		dispose: () => abort.abort(),
	};
	current = slip;

	const options = { capture: true, signal: abort.signal };
	document.addEventListener(
		"keydown",
		(event) => {
			if (!event.isTrusted || event.key !== "Escape" || event.isComposing) return;
			// 紙片を操作している最中の Esc は、ページに渡さない
			if (event.composedPath().includes(layer.host)) event.stopPropagation();
			void closeSlip();
		},
		options,
	);
	document.addEventListener(
		"pointerdown",
		(event) => {
			if (!event.isTrusted || event.composedPath().includes(layer.host)) return;
			if (closesOnOutsidePress(slip.state)) void closeSlip();
		},
		options,
	);
	window.addEventListener(
		"online",
		() => {
			if (slip.state.failure === "offline") send(slip, { type: "retry" });
		},
		{ signal: abort.signal },
	);
	// 別のタブでログインして戻ってきたら、続きから集める
	document.addEventListener(
		"visibilitychange",
		() => {
			const { phase } = slip.state;
			if (document.visibilityState !== "visible") return;
			if (phase === "login" || phase === "noSet") send(slip, { type: "retry" });
		},
		{ signal: abort.signal },
	);

	layer.raise();
	layer.root.append(frame);
	view.update(state);
	place(frame, anchor);
	view.enter(anchor, instant);
	connect(slip);
};
