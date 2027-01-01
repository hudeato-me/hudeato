import type { PartialGeneratedMeaning } from "@hudeato/schema";
import type { Rect, SlipCommand } from "../lib/messages";
import { isInProgress, type SlipState } from "../lib/state";
import {
	chevronIcon,
	closeIcon,
	h,
	inkStroke,
	prefersReducedMotion,
} from "./dom";
import { createInkWriter, type InkSegment } from "./ink-writer";
import { createReflow, ENTER_ANIMATION_ID } from "./reflow";
import {
	EASE_IN,
	EASE_OUT,
	ENTER_MS,
	ENTER_SCALE,
	ENTER_SHIFT,
	EXIT_MS,
	EXIT_SHIFT,
	FLIGHT_LIFT,
	SINK_MS,
	SPRING_PAPER,
	springSamples,
} from "./motion";

// 言葉を集めた紙片。状態を受け取って描くだけで、通信はしない。

const FRAME_MS = 1000 / 60;
const SHOWN_MEANINGS = 2;
const LONG_WORD = 14;

interface Action {
	label: string;
	command: SlipCommand;
	primary?: boolean;
}

const STATUS: Partial<Record<SlipState["phase"], string>> = {
	collecting: "集めています",
	writing: "書いています",
	collected: "集めました",
	already: "もう集めた言葉です",
	removed: "取り消しました",
};

const messageOf = (state: SlipState): string | null => {
	if (state.phase === "login") {
		return "ログインすると、このまま続きから集めます。";
	}
	if (state.phase === "noSet") {
		return "言葉を入れるセットがまだありません。作ると、このまま続きから集めます。";
	}
	if (state.phase !== "failed") return null;
	switch (state.failure) {
		case "offline":
			// 回線は生きているのに届かないときは、サーバー側の不調
			return navigator.onLine
				? "hudeato につながりませんでした。少し待って、もう一度お試しください。"
				: "インターネットにつながっていないようです。つながったら、続きから集めます。";
		case "rateLimited":
			return "操作が続いたので、少しだけ間をおく必要があります。1分ほどしてから、もう一度お試しください。";
		case "wordLimit":
			return state.limitMax === null
				? "言葉の上限に達したので、集められませんでした。"
				: `言葉の上限（${state.limitMax}件）に達したので、集められませんでした。`;
		case "forbidden":
			return "この拡張機能は、まだサーバーに許可されていません。";
		case "tooLong":
			return "長すぎて集められません（200文字まで）。短く選び直してください。";
		default:
			return "うまく集められませんでした。少し待って、もう一度お試しください。";
	}
};

const noticeOf = (
	state: SlipState,
): { text: string; action?: Action; problem?: boolean } | null => {
	const setName = state.sets.find((set) => set.id === state.setId)?.name;
	switch (state.notice) {
		case "retrying":
			return { text: "時間がかかっています。裏側で書き続けています。" };
		case "stillPending":
			return {
				text: "まだ書き終わっていません。",
				action: { label: "もう一度書く", command: { type: "rewrite" } },
			};
		case "aiLimit":
			return {
				text: "今月の AI 補完の上限に達したので、意味は空のままです。",
				action: {
					label: "プランを見る",
					command: { type: "openWeb", page: "plans" },
				},
			};
		case "completionFailed":
			return {
				text: "意味を書けませんでした。言葉は集めてあります。",
				action: { label: "もう一度書く", command: { type: "rewrite" } },
				problem: true,
			};
		case "movePending":
			return { text: `書き終えたら「${setName ?? "選んだセット"}」へ移します。` };
		case "moveFailed":
			return {
				text: "セットを移せませんでした。元のセットに入っています。",
				problem: true,
			};
		case "undoFailed":
			return {
				text: "取り消せませんでした。もう一度お試しください。",
				problem: true,
			};
		default:
			return null;
	}
};

const OPEN_WORD: Action = {
	label: "web で開く",
	command: { type: "openWeb", page: "word" },
};
const UNDO: Action = { label: "取り消す", command: { type: "undo" } };

const actionsOf = (state: SlipState): Action[] => {
	switch (state.phase) {
		case "collecting":
			return [UNDO];
		case "writing":
		case "collected":
			return state.wordId ? [UNDO, OPEN_WORD] : [UNDO];
		case "already":
			return [OPEN_WORD];
		case "removed":
			return [{ label: "もう一度集める", command: { type: "recollect" } }];
		case "login":
			return [
				{ label: "ログインする", command: { type: "login" }, primary: true },
			];
		case "noSet":
			return [
				{
					label: "web でセットを作る",
					command: { type: "login" },
					primary: true,
				},
			];
		case "failed":
			if (state.failure === "tooLong") return [];
			if (state.failure === "wordLimit") {
				return [
					{
						label: "プランを見る",
						command: { type: "openWeb", page: "plans" },
						primary: true,
					},
				];
			}
			return [{ label: "もう一度", command: { type: "retry" }, primary: true }];
	}
};

const metaOf = (meaning: PartialGeneratedMeaning): string =>
	[meaning.phonetic?.trim(), meaning.partOfSpeech?.trim()]
		.filter(Boolean)
		.join("\u3000");

const hasContent = (meaning: PartialGeneratedMeaning) =>
	Boolean(
		meaning.meaning || meaning.phonetic || meaning.partOfSpeech || meaning.example,
	);

const createMeaningBlock = (index: number) => {
	const meta = h("p", { class: "field meta" });
	const definition = h("p", { class: "field definition" });
	const example = h("p", { class: "field example" });
	const root = h(
		"div",
		{ class: index === 0 ? "meaning first" : "meaning" },
		meta,
		definition,
		example,
	);
	return { root, meta, definition, example };
};

export interface SlipView {
	element: HTMLElement;
	update(state: SlipState): void;
	/**
	 * 現れる。anchor があれば、言葉が選んだ場所から紙片へ移ってくる。
	 * instant はキーボードから呼んだときで、動かさずに出す。
	 */
	enter(anchor: Rect | null, instant?: boolean): void;
	/** 去る。dismiss は閉じる操作への応答、fold は紙がひとりでに片付くとき。 */
	leave(reason: "dismiss" | "fold"): Promise<void>;
}

export const createSlip = ({
	variant,
	send,
	onClose,
}: {
	/** floating はページの上、inline はポップアップの中 */
	variant: "floating" | "inline";
	send: (command: SlipCommand) => void;
	onClose?: () => void;
}): SlipView => {
	const writer = createInkWriter({ reducedMotion: prefersReducedMotion });

	const select = h("select", { "aria-label": "集める先のセット" });
	const setPicker = h("label", { class: "set" }, select, chevronIcon());
	const brand = h("span", { class: "set" }, "hudeato");
	const close = h(
		"button",
		{ type: "button", class: "button icon-only", "aria-label": "閉じる" },
		closeIcon(),
	);
	const head = h("div", { class: "head" }, brand, setPicker, close);

	const word = h("div", { class: "word" });
	const underline = inkStroke("underline");
	const meanings = h("div", {});
	const more = h("p", { class: "more" });
	const message = h("p", { class: "message" });
	const noticeText = h("span", {});
	const noticeAction = h("button", { type: "button", class: "button" });
	const notice = h("p", { class: "notice" }, noticeText, noticeAction);
	const source = h("p", { class: "source" });
	const title = h("div", { class: "title" }, word, underline, message);
	const scroll = h(
		"div",
		{ class: "scroll" },
		meanings,
		more,
		notice,
		source,
	);

	const status = h("span", { class: "status" });
	const actions = h("div", { class: "actions" });
	const foot = h("div", { class: "foot" }, status, actions);
	// 書いている途中の文字を読み上げると途切れるので、結果だけを知らせる
	const announcement = h("p", { class: "visually-hidden", "aria-live": "polite" });

	const paper = h("div", { class: "paper" });
	const content = h(
		"div",
		{ class: "content" },
		head,
		title,
		foot,
		scroll,
		announcement,
	);
	const element = h(
		"div",
		variant === "floating"
			? { class: "slip", role: "dialog", "aria-label": "hudeato に集める", lang: "ja" }
			: { class: "slip", lang: "ja" },
		paper,
		content,
	);
	if (variant === "inline") head.remove();

	const reflow = createReflow({
		container: content,
		paper,
		isAbove: () => element.parentElement?.classList.contains("above") ?? false,
		reducedMotion: prefersReducedMotion,
	});

	const blocks: ReturnType<typeof createMeaningBlock>[] = [];
	let actionKey = "";
	let setsKey = "";
	let announced = "";
	let latest: SlipState | null = null;

	const run = (command: SlipCommand) => (event: Event) => {
		// ページのスクリプトが作った操作では動かさない
		if (!event.isTrusted) return;
		send(command);
	};

	close.addEventListener("click", (event) => {
		if (event.isTrusted) onClose?.();
	});
	select.addEventListener("change", (event) => {
		if (event.isTrusted) send({ type: "switchSet", setId: select.value });
	});
	noticeAction.addEventListener("click", (event) => {
		const action = latest && noticeOf(latest)?.action;
		if (action) run(action.command)(event);
	});

	const renderSets = (state: SlipState) => {
		const key = JSON.stringify(state.sets);
		if (key !== setsKey) {
			setsKey = key;
			select.replaceChildren(
				...state.sets.map((set) => h("option", { value: set.id }, set.name)),
			);
		}
		if (state.setId) select.value = state.setId;
		const hasSets = state.sets.length > 0 && state.phase !== "login";
		setPicker.hidden = !hasSets;
		setPicker.style.display = hasSets ? "" : "none";
		brand.style.display = hasSets ? "none" : "";
		brand.style.paddingLeft = "8px";
	};

	const renderMeanings = (state: SlipState) => {
		const inProgress = isInProgress(state) || state.notice === "retrying";
		const showsMeanings = ["collecting", "writing", "collected", "already"].includes(
			state.phase,
		);
		const filled = showsMeanings ? state.meanings.filter(hasContent) : [];
		const visible = filled.slice(0, SHOWN_MEANINGS);
		const count = Math.max(visible.length, inProgress ? 1 : 0);

		while (blocks.length < count) {
			const block = createMeaningBlock(blocks.length);
			blocks.push(block);
			meanings.append(block.root);
		}
		while (blocks.length > count) blocks.pop()!.root.remove();

		meanings.classList.toggle("drafting", inProgress);
		meanings.classList.toggle("settled", !inProgress);

		const segments: InkSegment[] = [];
		blocks.forEach((block, index) => {
			const meaning = visible[index] ?? {};
			const meta = metaOf(meaning);
			if (meta !== block.meta.textContent) {
				block.meta.textContent = meta;
				block.meta.classList.toggle("arrived", inProgress);
				block.meta.toggleAttribute("data-has", Boolean(meta));
			}
			for (const [field, text] of [
				[block.definition, meaning.meaning ?? ""],
				[block.example, meaning.example ?? ""],
			] as const) {
				field.toggleAttribute("data-has", Boolean(text));
				segments.push({ element: field, text });
			}
		});
		writer.set(segments, !inProgress, state.phase === "already");

		const rest = filled.length - visible.length;
		const isEmpty =
			!inProgress &&
			filled.length === 0 &&
			(state.phase === "collected" || state.phase === "already") &&
			!state.notice;
		more.textContent = rest > 0 ? `ほか ${rest} 件の意味は web で読めます。` : "";
		if (isEmpty) more.textContent = "意味はまだ書かれていません。";
		more.hidden = !more.textContent;
	};

	const trackReflow = () =>
		reflow.track([
			...[head, title, foot, more, notice, source].map((part) => ({
				element: part,
			})),
			...blocks.flatMap((block, index) => {
				const fields = [block.meta, block.definition, block.example];
				// 2つ目からの語義は、区切りの線ごと動かす
				return index === 0
					? fields.map((field) => ({ element: field }))
					: [
							{ element: block.root },
							...fields.map((field) => ({
								element: field,
								within: block.root,
							})),
						];
			}),
		]);

	const renderActions = (state: SlipState) => {
		const next = actionsOf(state);
		const key = next.map((action) => action.label).join("|");
		if (key === actionKey) return;
		actionKey = key;
		const root = element.getRootNode() as Document | ShadowRoot;
		const hadFocus = actions.contains(root.activeElement);
		actions.replaceChildren(
			...next.map((action) => {
				const button = h(
					"button",
					{
						type: "button",
						class: action.primary ? "button primary" : "button",
					},
					action.label,
				);
				button.addEventListener("click", run(action.command));
				return button;
			}),
		);
		// キーボードで操作していたら、行き先を失わないようにする
		if (hadFocus) actions.querySelector("button")?.focus();
	};

	const announce = (state: SlipState) => {
		const settled =
			state.phase === "collected" ||
			state.phase === "already" ||
			state.phase === "removed";
		if (!settled) return;
		const first = state.meanings.find((meaning) => meaning.meaning)?.meaning;
		const text = `${STATUS[state.phase]}。${state.text}${first ? `：${first}` : ""}`;
		if (text === announced) return;
		announced = text;
		announcement.textContent = text;
	};

	return {
		element,

		update(state) {
			if (latest && latest.jobId !== state.jobId) writer.reset();
			latest = state;
			renderSets(state);

			word.textContent = state.text;
			word.classList.toggle("long", state.text.length > LONG_WORD);
			element.classList.toggle(
				"is-inked",
				Boolean(state.wordId) && state.phase !== "removed",
			);

			renderMeanings(state);
			trackReflow();

			const messageText = messageOf(state);
			message.textContent = messageText ?? "";
			message.hidden = !messageText;

			const noticed = noticeOf(state);
			notice.hidden = !noticed;
			notice.classList.toggle("problem", Boolean(noticed?.problem));
			noticeText.textContent = noticed?.text ?? "";
			noticeAction.textContent = noticed?.action?.label ?? "";
			noticeAction.style.display = noticed?.action ? "" : "none";

			const showsSource =
				Boolean(state.sourceTitle) &&
				(state.phase === "writing" || state.phase === "collected");
			source.textContent = showsSource ? `出典\u3000${state.sourceTitle}` : "";
			source.hidden = !showsSource;

			// 言葉の下に何も無いときは、区切りの線を引かない
			element.classList.toggle(
				"is-bare",
				meanings.childElementCount === 0 &&
					more.hidden &&
					notice.hidden &&
					source.hidden,
			);

			status.textContent = STATUS[state.phase] ?? "";
			renderActions(state);
			announce(state);
		},

		enter(anchor, instant = false) {
			if (instant) return;
			// 紙の地は最初から不透明にする（透けると、後ろのページの文字と重なって読めない）
			const fade = [{ opacity: 0 }, { opacity: 1 }];
			const reveal = (part: Element, delay = 0) =>
				part.animate(fade, {
					duration: ENTER_MS,
					delay,
					easing: EASE_OUT,
					fill: "backwards",
				});
			if (prefersReducedMotion()) {
				reveal(content);
				return;
			}
			const box = element.getBoundingClientRect();
			const below = !anchor || anchor.top < box.top;
			// 紙は、押した場所の側から出てくる
			if (anchor) {
				const originX = Math.min(
					Math.max(anchor.left + anchor.width / 2 - box.left, 0),
					box.width,
				);
				element.style.transformOrigin = `${originX}px ${below ? 0 : box.height}px`;
			}
			const shift = below ? -ENTER_SHIFT : ENTER_SHIFT;
			const paperIn = [
				{ transform: `translateY(${shift}px) scale(${ENTER_SCALE})` },
				{ transform: "none" },
			];
			if (!anchor) {
				element.animate(paperIn, { duration: ENTER_MS, easing: EASE_OUT });
				reveal(content);
				return;
			}
			const target = word.getBoundingClientRect();
			paper.style.transformOrigin = element.style.transformOrigin;
			paper.animate(paperIn, {
				id: ENTER_ANIMATION_ID,
				duration: ENTER_MS,
				easing: EASE_OUT,
			});
			for (const part of [underline, message, foot, scroll]) reveal(part);
			// 見出しは、言葉がそこを通り過ぎてから出す
			reveal(head, EXIT_MS);

			// 言葉だけは、ページの上の文字の位置から弧を描いて紙片に収まる
			const scale = Math.min(Math.max(anchor.height / target.height, 0.5), 1.1);
			const dx = anchor.left - target.left;
			const dy =
				anchor.top + anchor.height / 2 - (target.top + target.height / 2);
			const samples = springSamples(SPRING_PAPER, FRAME_MS);
			const duration = (samples.length - 1) * FRAME_MS;
			word.animate(
				samples.map((progress) => {
					const rest = 1 - progress;
					const lift =
						FLIGHT_LIFT * Math.sin(Math.PI * Math.min(progress, 1));
					return {
						transform: `translate(${dx * rest}px, ${dy * rest - lift}px) scale(${scale + (1 - scale) * progress})`,
					};
				}),
				{ duration, easing: "linear" },
			);
			// 着いたところで墨が一度沈み、下の一画が引かれる
			const landing = Math.round(duration * 0.55);
			word.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }], {
				duration: SINK_MS,
				delay: landing,
				easing: EASE_OUT,
				pseudoElement: "::before",
			});
			element.style.setProperty("--ink-delay", `${landing}ms`);
			setTimeout(
				() => element.style.removeProperty("--ink-delay"),
				duration * 2,
			);
		},

		async leave(reason) {
			// 去り始めた紙は、もう操作を受け付けない
			element.inert = true;
			element.style.pointerEvents = "none";
			const animation = element.animate(
				prefersReducedMotion()
					? [{ opacity: 1 }, { opacity: 0 }]
					: [
							{ opacity: 1, transform: "none" },
							{ opacity: 0, transform: `translateY(${EXIT_SHIFT}px)` },
						],
				{
					duration: EXIT_MS,
					easing: reason === "dismiss" ? EASE_OUT : EASE_IN,
					fill: "forwards",
				},
			);
			await animation.finished.catch(() => {});
		},
	};
};
