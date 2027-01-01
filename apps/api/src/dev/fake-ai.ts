import type { GeneratedMeaning } from "@hudeato/schema";
import { EMBEDDING_DIM } from "../db/word-schema";
import type { AiClient } from "../modules/ai/workers-ai";
import { sense } from "./dictionary-entry";
import { FAKE_DICTIONARY } from "./fake-dictionary";
import { SEED_DICTIONARY } from "./seed-data";

// ===========================================================================
// ローカル開発用の偽 Workers AI。
// gpt-oss は Responses API の応答形（stream なら同じ名前の SSE イベント）、
// 埋め込みは文字列から決まるベクトルを返す。
// ===========================================================================

export interface FakeAiOptions {
	// 生成1回にかける時間。ストリーミングの見え方を調整する。
	delayMs?: number;
}

const DEFAULT_DELAY_MS = 1500;
// 生成全体のうち、最初の文字が出るまでの割合
const FIRST_TEXT_RATIO = 0.25;
const DELTA_CHARS = 4;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// 辞書に無い言葉は、形だけ整った当たり障りのない説明を返す。
const genericMeanings = (word: string): GeneratedMeaning[] => {
	const isLatin = /^[\x20-\x7e]+$/.test(word);
	return [
		isLatin
			? sense(
					`「${word}」が指す物事や様子（ローカル環境の仮の説明）`,
					"名詞",
					`/${word.toLowerCase()}/`,
					`I came across the word "${word}" in a book today.`,
					`a sense of ${word}`,
					`${word}-like`,
					"ローカル環境では語源を調べていません",
				)
			: sense(
					`「${word}」という言葉が表す、心にとめておきたい物事や様子（ローカル環境の仮の説明）`,
					"名詞",
					word,
					`旅先の看板に「${word}」と書かれていた。`,
					`${word}を感じる`,
					`${word}らしさ`,
					"ローカル環境では語源を調べていません",
				),
	];
};

export const lookupFakeMeanings = (word: string): GeneratedMeaning[] => {
	const key = word.trim().normalize("NFC");
	return (
		FAKE_DICTIONARY[key] ??
		SEED_DICTIONARY[key] ??
		FAKE_DICTIONARY[key.toLowerCase()] ??
		SEED_DICTIONARY[key.toLowerCase()] ??
		genericMeanings(key)
	);
};

// input（文字列 / メッセージ配列）や messages から、本文の文字列を集める。
const collectText = (value: unknown): string => {
	if (typeof value === "string") return value;
	if (Array.isArray(value)) return value.map(collectText).join("\n");
	if (value != null && typeof value === "object") {
		const { content, text } = value as { content?: unknown; text?: unknown };
		return collectText(content ?? text ?? "");
	}
	return "";
};

const extractWord = (inputs: Record<string, unknown>): string => {
	const text = collectText(inputs.input ?? inputs.messages ?? inputs.prompt);
	const match =
		/言葉「([\s\S]+?)」の語義/.exec(text) ?? /「([\s\S]+?)」/.exec(text);
	return match?.[1] ?? text.trim().slice(0, 40);
};

const fnv1a = (text: string): number => {
	let hash = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
};

// 文字の 1-gram / 2-gram を次元に振り分ける。似た文字列ほど近くなる。
export const fakeEmbedding = (text: string): number[] => {
	const vector = new Array<number>(EMBEDDING_DIM).fill(0);
	const chars = Array.from(text.trim().normalize("NFC").toLowerCase());
	const add = (gram: string, weight: number) => {
		const hash = fnv1a(gram);
		vector[hash % EMBEDDING_DIM] += hash & 0x80000000 ? -weight : weight;
	};
	chars.forEach((char, i) => {
		add(char, 1);
		if (i > 0) add(chars[i - 1] + char, 2);
	});
	// 空文字でもゼロベクトルにしない（コサイン距離が定まらないため）
	add(`whole:${text}`, 1);
	const norm = Math.hypot(...vector) || 1;
	return vector.map((v) => v / norm);
};

const outputMessage = (id: string, text: string) => ({
	id,
	type: "message",
	role: "assistant",
	status: "completed",
	content: [{ type: "output_text", text, annotations: [], logprobs: [] }],
});

const responseObject = (
	id: string,
	model: string,
	status: "in_progress" | "completed",
	output: unknown[],
) => ({
	id,
	object: "response",
	created_at: Math.floor(Date.now() / 1000),
	model,
	status,
	output,
	usage:
		status === "completed"
			? { input_tokens: 200, output_tokens: 150, total_tokens: 350 }
			: null,
});

// [送る前に待つ時間, イベント]
type TimedEvent = [number, Record<string, unknown> & { type: string }];

const responseEvents = (
	model: string,
	text: string,
	delayMs: number,
): TimedEvent[] => {
	const responseId = `resp_${crypto.randomUUID()}`;
	const reasoningId = `rs_${crypto.randomUUID()}`;
	const messageId = `msg_${crypto.randomUUID()}`;
	const chars = Array.from(text);
	const deltas: string[] = [];
	for (let i = 0; i < chars.length; i += DELTA_CHARS) {
		deltas.push(chars.slice(i, i + DELTA_CHARS).join(""));
	}
	const thinkingMs = delayMs * FIRST_TEXT_RATIO;
	const deltaMs = (delayMs - thinkingMs) / Math.max(deltas.length, 1);

	const reasoning = {
		id: reasoningId,
		type: "reasoning",
		summary: [],
		content: [{ type: "reasoning_text", text: "語義を整理する。" }],
	};
	const textPosition = {
		item_id: messageId,
		output_index: 1,
		content_index: 0,
	};
	const message = outputMessage(messageId, text);

	return [
		[0, { type: "response.created", response: responseObject(responseId, model, "in_progress", []) }],
		[0, { type: "response.in_progress", response: responseObject(responseId, model, "in_progress", []) }],
		[0, { type: "response.output_item.added", output_index: 0, item: { ...reasoning, content: [] } }],
		// 本文ではない差分も混ざるので、受け取る側は type で選ぶ必要がある
		[thinkingMs, { type: "response.reasoning_text.delta", item_id: reasoningId, output_index: 0, content_index: 0, delta: "語義を整理する。" }],
		[0, { type: "response.output_item.done", output_index: 0, item: reasoning }],
		[0, { type: "response.output_item.added", output_index: 1, item: { ...message, status: "in_progress", content: [] } }],
		[0, { type: "response.content_part.added", ...textPosition, part: { type: "output_text", text: "", annotations: [] } }],
		...deltas.map(
			(delta): TimedEvent => [deltaMs, { type: "response.output_text.delta", ...textPosition, delta }],
		),
		[0, { type: "response.output_text.done", ...textPosition, text }],
		[0, { type: "response.content_part.done", ...textPosition, part: message.content[0] }],
		[0, { type: "response.output_item.done", output_index: 1, item: message }],
		[0, { type: "response.completed", response: responseObject(responseId, model, "completed", [reasoning, message]) }],
	];
};

const eventStream = (events: TimedEvent[]): ReadableStream<Uint8Array> => {
	const encoder = new TextEncoder();
	let index = 0;
	let cancelled = false;
	return new ReadableStream<Uint8Array>({
		async pull(controller) {
			const [waitMs, event] = events[index];
			if (waitMs > 0) await sleep(waitMs);
			if (cancelled) return;
			const data = JSON.stringify({ ...event, sequence_number: index });
			controller.enqueue(
				encoder.encode(`event: ${event.type}\ndata: ${data}\n\n`),
			);
			index += 1;
			if (index === events.length) controller.close();
		},
		cancel() {
			cancelled = true;
		},
	});
};

export const createFakeAi = ({
	delayMs = DEFAULT_DELAY_MS,
}: FakeAiOptions = {}): AiClient => ({
	run: async (model, inputs) => {
		if (model.includes("embedding")) {
			const texts = [inputs.text].flat().map(String);
			return {
				shape: [texts.length, EMBEDDING_DIM],
				data: texts.map(fakeEmbedding),
			};
		}

		const text = JSON.stringify({
			meanings: lookupFakeMeanings(extractWord(inputs)),
		});
		if (inputs.stream === true) {
			return eventStream(responseEvents(model, text, delayMs));
		}
		await sleep(delayMs);
		return responseObject(`resp_${crypto.randomUUID()}`, model, "completed", [
			outputMessage(`msg_${crypto.randomUUID()}`, text),
		]);
	},
});
