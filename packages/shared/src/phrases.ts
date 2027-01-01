// 日本語を語の途中で折らないための区切り。
// 句読点と括弧の切れ目（まとまり）と、その中の文節を返す。文字列そのものは変えない。
// 文節の判定は BudouX の日本語モデルの採点による。
import { JA_WEIGHTS } from "./phrases-ja-model";

const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
const HIRAGANA = /[\u3041-\u309f]/;
/** この後ろはまとまりの切れ目 */
const CLOSES_CLAUSE = /[、。，．！？!?）】〕〉》\n]/;
/** 後ろに助詞が続くことが多いので、ひらがなの前では切れ目にしない */
const CLOSES_QUOTE = /[」』]/;
const OPENS = /[（「『【〔〈《([]/;
/** 行の頭に置かない字 */
const NEVER_STARTS =
	/[\s\p{M}、。，．・：；！？!?）」』】〕〉》)\]｝}ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶーゝゞ々…‥―—\uff9e\uff9f]/u;
const LATIN = /[A-Za-z0-9'’%.,_-]/;
const NOT_LETTERS = /[\p{P}\p{S}\s]/gu;

/** これより短いまとまりは、ひと行に取り残されないよう隣とつなぐ */
const CLAUSE_MIN = 3;
/** ひらがなの間の区切りをつないで作る文節の上限 */
const GLUED_MAX = 7;
const WORD_JOINER = "\u2060";

const TOTAL_WEIGHT = Object.values(JA_WEIGHTS)
	.flatMap((group) => Object.values(group))
	.reduce((sum, weight) => sum + weight, 0);

const weigh = (group: string, feature: string) =>
	JA_WEIGHTS[group]?.[feature] ?? 0;

// chars[i] の前で区切れるかをモデルで採点する
function isModelBreak(chars: string[], i: number) {
	const at = (from: number, length: number) =>
		from < 0 || from + length > chars.length
			? ""
			: chars.slice(from, from + length).join("");
	let score = 0;
	for (let n = 0; n < 6; n++) score += weigh(`UW${n + 1}`, at(i - 3 + n, 1));
	for (let n = 0; n < 3; n++) score += weigh(`BW${n + 1}`, at(i - 2 + n, 2));
	for (let n = 0; n < 4; n++) score += weigh(`TW${n + 1}`, at(i - 3 + n, 3));
	return 2 * score > TOTAL_WEIGHT;
}

const lettersIn = (text: string) =>
	Array.from(text.replace(NOT_LETTERS, "")).length;

const closesClause = (before: string, after: string) => {
	const last = before.slice(-1);
	if (OPENS.test(after.charAt(0))) return true;
	if (CLOSES_QUOTE.test(last)) return !HIRAGANA.test(after.charAt(0));
	return CLOSES_CLAUSE.test(last);
};

const canBreak = (previous: string, next: string) =>
	!NEVER_STARTS.test(next) &&
	!OPENS.test(previous) &&
	!(LATIN.test(previous) && LATIN.test(next));

function breakAll(chars: string[]) {
	const phrases: string[] = [];
	let current = chars[0] ?? "";
	for (let i = 1; i < chars.length; i++) {
		const previous = chars[i - 1] ?? "";
		const next = chars[i] ?? "";
		if (
			canBreak(previous, next) &&
			(closesClause(previous, next) || isModelBreak(chars, i))
		) {
			phrases.push(current);
			current = next;
		} else {
			current += next;
		}
	}
	phrases.push(current);
	return phrases;
}

// 1文字だけの文節と、ひらがなの語の途中に見える区切りをつなぐ
function joinFragments(phrases: string[]) {
	const joined: string[] = [];
	let carried = "";
	for (const [index, phrase] of phrases.entries()) {
		const piece = carried + phrase;
		carried = "";
		const previous = joined.at(-1);
		const size = lettersIn(piece);
		const backward =
			previous !== undefined && !closesClause(previous, piece);
		const splitsKana =
			backward &&
			HIRAGANA.test(previous.slice(-1)) &&
			HIRAGANA.test(piece.charAt(0)) &&
			Math.min(size, lettersIn(previous)) <= 2 &&
			size + lettersIn(previous) <= GLUED_MAX;
		// 「生き生き」のような畳語は一語
		const repeats = backward && size > 1 && piece.startsWith(previous);
		if (backward && (size <= 1 || splitsKana || repeats)) {
			joined[joined.length - 1] = previous + piece;
		} else if (
			size <= 1 &&
			index < phrases.length - 1 &&
			!piece.endsWith("\n")
		) {
			carried = piece;
		} else {
			joined.push(piece);
		}
	}
	return joined;
}

function groupClauses(phrases: string[]) {
	const clauses: string[][] = [];
	for (const phrase of phrases) {
		const clause = clauses.at(-1);
		const previous = clause?.at(-1);
		if (clause && previous && !closesClause(previous, phrase)) {
			clause.push(phrase);
		} else {
			clauses.push([phrase]);
		}
	}
	const grouped: string[][] = [];
	let carried: string[] = [];
	for (const [index, clause] of clauses.entries()) {
		const merged = [...carried, ...clause];
		carried = [];
		const text = merged.join("");
		if (lettersIn(text) >= CLAUSE_MIN || text.endsWith("\n")) {
			grouped.push(merged);
		} else if (index < clauses.length - 1) {
			carried = merged;
		} else {
			const previous = grouped.at(-1);
			if (previous && !previous.join("").endsWith("\n")) {
				previous.push(...merged);
			} else {
				grouped.push(merged);
			}
		}
	}
	return grouped;
}

/** まとまりごとの文節。つなげると元の文字列になる。日本語を含まなければ分けない */
export function splitPhrases(text: string): string[][] {
	if (!JAPANESE.test(text)) return [[text]];
	return groupClauses(joinFragments(breakAll(Array.from(text))));
}

/**
 * 1文字ずつに分け、文節の中には行を折らせない見えない結合子を添える。
 * 文節で折る指定ができない描画先のためのもので、字数は変わらない
 */
export function glueCharacters(text: string): string[] {
	const phrases = splitPhrases(text).flat();
	if (!JAPANESE.test(text)) return Array.from(text);
	return phrases.flatMap((phrase) =>
		Array.from(phrase).map((char, index, chars) => {
			const next = chars[index + 1];
			const joins =
				next !== undefined &&
				!/\s/.test(char + next) &&
				(JAPANESE.test(char + next) || NEVER_STARTS.test(next));
			return joins ? char + WORD_JOINER : char;
		}),
	);
}

/** 字の大きさを 1 としたおおよその幅。欧文は半分強と見る */
export const textWidth = (text: string) =>
	Array.from(text).reduce(
		(width, char) =>
			width +
			(char === WORD_JOINER || char === "\n"
				? 0
				: (char.codePointAt(0) ?? 0) < 0x2e80
					? 0.55
					: 1),
		0,
	);

/** いちばん長い文節の幅。大きく見せる字は、これが入る大きさにする。日本語を含まなければ 0 */
export const longestPhraseWidth = (text: string) =>
	JAPANESE.test(text)
		? Math.max(...splitPhrases(text).flat().map(textWidth))
		: 0;

/**
 * 幅 maxWidth（字の大きさを 1 とする）に合わせて改行を入れる。
 * まずまとまりの切れ目で折り、まとまりが入らないときだけ文節で折る
 */
export function composeLines(text: string, maxWidth: number): string {
	if (!JAPANESE.test(text)) return text;
	const lines: string[] = [];
	let line = "";
	const wrap = () => {
		if (line) lines.push(line);
		line = "";
	};
	const fits = (piece: string) => textWidth(line + piece) <= maxWidth;
	for (const clause of splitPhrases(text)) {
		const whole = clause.join("");
		const pieces = fits(whole)
			? [whole]
			: textWidth(whole) <= maxWidth
				? (wrap(), [whole])
				: clause;
		for (const piece of pieces) {
			if (!fits(piece)) wrap();
			line += piece;
			if (line.endsWith("\n")) {
				line = line.slice(0, -1);
				lines.push(line);
				line = "";
			}
		}
	}
	wrap();
	return lines.join("\n");
}
