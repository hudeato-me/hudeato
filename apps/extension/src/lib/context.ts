// 言葉に出会った文脈（その一文・ページ名・URL）を取り出して、出典の欄の形にする。

const SENTENCE_MAX_LENGTH = 200;
const TITLE_MAX_LENGTH = 200;
const URL_MAX_LENGTH = 1000;

interface Range {
	start: number;
	end: number;
}

// 連続する空白を1つにまとめ、元の位置がまとめた後のどこになるかも返す。
// HTML の整形のための改行を、文の切れ目にしないため。
const collapseWhitespace = (
	text: string,
	range: Range,
	keepNewlines: boolean,
) => {
	const blank = keepNewlines ? /[^\S\n]/u : /\s/u;
	let collapsed = "";
	const moved = { start: -1, end: -1 };
	for (let index = 0; index <= text.length; index += 1) {
		if (index === range.start) moved.start = collapsed.length;
		if (index === range.end) moved.end = collapsed.length;
		const char = text.charAt(index);
		if (!blank.test(char)) collapsed += char;
		else if (!collapsed.endsWith(" ")) collapsed += " ";
	}
	return { text: collapsed, range: moved };
};

// 長すぎる文は、選んだ言葉が残るように前後を切り詰める。
const clip = (sentence: string, focus: Range, max: number): string => {
	if (sentence.length <= max) return sentence;
	const room = Math.max(max - (focus.end - focus.start), 0);
	const start = Math.max(
		0,
		Math.min(focus.start - Math.floor(room / 2), sentence.length - max),
	);
	const end = Math.min(sentence.length, start + max);
	const head = start > 0 ? "…" : "";
	const tail = end < sentence.length ? "…" : "";
	return `${head}${sentence.slice(start, end).trim()}${tail}`;
};

/**
 * ブロックの本文のうち、選択した範囲 [start, end) を含む文を返す。
 * keepNewlines は pre や textarea のように改行に意味があるときに使う。
 */
export const extractSentence = (
	blockText: string,
	selection: Range,
	{
		locale = "ja",
		keepNewlines = false,
	}: { locale?: string; keepNewlines?: boolean } = {},
): string | null => {
	const { text, range } = collapseWhitespace(
		blockText,
		selection,
		keepNewlines,
	);
	if (range.start < 0 || range.end < range.start) return null;

	let sentenceStart = -1;
	let sentenceEnd = -1;
	const segmenter = createSegmenter(locale);
	for (const { index, segment } of segmenter.segment(text)) {
		const segmentEnd = index + segment.length;
		if (sentenceStart < 0 && range.start < segmentEnd) sentenceStart = index;
		if (sentenceStart >= 0) sentenceEnd = segmentEnd;
		if (sentenceStart >= 0 && range.end <= segmentEnd) break;
	}
	if (sentenceStart < 0) return null;

	const raw = text.slice(sentenceStart, sentenceEnd);
	const leading = raw.length - raw.trimStart().length;
	const sentence = raw.trim();
	if (!sentence) return null;
	const focus = {
		start: Math.max(range.start - sentenceStart - leading, 0),
		end: Math.max(range.end - sentenceStart - leading, 0),
	};
	return clip(sentence, focus, SENTENCE_MAX_LENGTH);
};

// ページの lang 属性が壊れていても、文の区切りは続ける
const createSegmenter = (locale: string): Intl.Segmenter => {
	try {
		return new Intl.Segmenter(locale || "ja", { granularity: "sentence" });
	} catch {
		return new Intl.Segmenter("ja", { granularity: "sentence" });
	}
};

// 広告の追跡用の印と、開いた人を特定できる値は残さない
const DROPPED_PARAMS =
	/^(utm_.+|fbclid|gclid|yclid|mc_eid|mc_cid|igshid|.*token.*|.*session.*|.*secret.*|.*password.*|auth|key|code|sig|signature|email)$/iu;

/** 出典に残せる URL だけを返す。http(s) 以外（file: など）は手元の情報なので残さない。 */
export const toSourceUrl = (value: string | undefined): string | null => {
	if (!value) return null;
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return null;
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") return null;
	url.username = "";
	url.password = "";
	for (const name of [...url.searchParams.keys()]) {
		if (DROPPED_PARAMS.test(name)) url.searchParams.delete(name);
	}
	if (/token|session/iu.test(url.hash)) url.hash = "";
	const href = url.href;
	// 途中で切れた URL は開けないので、長すぎるときはページの場所だけにする
	return href.length <= URL_MAX_LENGTH
		? href
		: `${url.origin}${url.pathname}`.slice(0, URL_MAX_LENGTH);
};

/** 出典の欄の値。「選択を含む一文」・ページ名・URL を改行で並べる。 */
export const buildSource = ({
	word,
	sentence,
	title,
	url,
}: {
	word: string;
	sentence?: string | null;
	title?: string | null;
	url?: string | null;
}): string | null => {
	const context = sentence?.trim();
	const pageName = title?.replace(/\s+/gu, " ").trim().slice(0, TITLE_MAX_LENGTH);
	const lines = [
		context && context !== word ? `「${context}」` : null,
		pageName || null,
		toSourceUrl(url ?? undefined),
	].filter((line): line is string => Boolean(line));
	return lines.length > 0 ? lines.join("\n") : null;
};
