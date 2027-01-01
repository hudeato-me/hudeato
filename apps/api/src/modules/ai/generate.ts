import {
	COMPLETABLE_FIELDS,
	WordCompletionResultSchema,
	type CompletableField,
	type GeneratedMeaning,
	type PartialGeneratedMeaning,
	type WordCompletionResult,
} from "@hudeato/schema";
import { parsePartialJson } from "@hudeato/shared";
import {
	MAX_GENERATED_MEANINGS,
	type GenerationInput,
	type MeaningGenerator,
} from "./generator";
import { withRetry, type RetryOptions } from "./retry";

// ===========================================================================
// 生成元の差分テキストを、検証済みの意味と生成途中のスナップショットにする。
// 出力は共有キャッシュにも載るため、件数と長さをここで制限する。
// ===========================================================================

// 項目ごとの文字数の上限。プロンプトで頼む長さより余裕を持たせる。
const FIELD_MAX_LENGTH: Record<CompletableField, number> = {
	meaning: 300,
	partOfSpeech: 40,
	phonetic: 100,
	example: 400,
	collocation: 200,
	synonym: 200,
	etymology: 300,
};

// 生成途中のスナップショットを送る最短の間隔。
const PARTIAL_INTERVAL_MS = 60;

// サロゲートペアを途中で切らないように、コードポイント単位で切り詰める。
const clampText = (value: string, maxLength: number): string =>
	value.length <= maxLength
		? value
		: Array.from(value).slice(0, maxLength).join("");

// 件数と長さを上限に収め、意味が空のものは捨てる。空欄は null にそろえる。
export const clampMeanings = (
	meanings: GeneratedMeaning[],
): GeneratedMeaning[] =>
	meanings
		.flatMap((source) => {
			const meaning = clampText(source.meaning.trim(), FIELD_MAX_LENGTH.meaning);
			if (!meaning) return [];
			const clamped: GeneratedMeaning = { meaning };
			for (const field of COMPLETABLE_FIELDS) {
				if (field === "meaning") continue;
				const value = source[field]?.trim();
				clamped[field] = value
					? clampText(value, FIELD_MAX_LENGTH[field])
					: null;
			}
			return [clamped];
		})
		.slice(0, MAX_GENERATED_MEANINGS);

// 構造化出力が効かないと、JSON がコードブロックで包まれて届くことがある。
const stripCodeFence = (text: string): string =>
	text.replace(/^\s*```(?:json)?\s*/, "").replace(/\s*```\s*$/, "");

// 途中まで届いた出力を、画面に出せる形にする。まだ何も無ければ空配列。
export const toPartialMeanings = (text: string): PartialGeneratedMeaning[] => {
	const parsed = parsePartialJson(stripCodeFence(text));
	const meanings = (parsed as { meanings?: unknown } | undefined)?.meanings;
	if (!Array.isArray(meanings)) return [];
	return meanings.slice(0, MAX_GENERATED_MEANINGS).flatMap((item) => {
		if (item == null || typeof item !== "object") return [];
		const partial: PartialGeneratedMeaning = {};
		for (const field of COMPLETABLE_FIELDS) {
			const value = (item as Record<string, unknown>)[field];
			if (typeof value === "string") {
				partial[field] = clampText(value, FIELD_MAX_LENGTH[field]);
			} else if (value === null) {
				partial[field] = null;
			}
		}
		return Object.keys(partial).length > 0 ? [partial] : [];
	});
};

// 最初のスナップショットはすぐ送り、以降は間引く。間引いた分は間隔が明けたら送る。
const createPartialEmitter = (
	onPartial: (meanings: PartialGeneratedMeaning[]) => void,
) => {
	let text = "";
	let lastSnapshot = "";
	let lastEmittedAt = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const emit = () => {
		timer = undefined;
		const meanings = toPartialMeanings(text);
		const snapshot = JSON.stringify(meanings);
		if (meanings.length === 0 || snapshot === lastSnapshot) return;
		lastSnapshot = snapshot;
		lastEmittedAt = Date.now();
		onPartial(meanings);
	};

	return {
		update: (accumulated: string) => {
			text = accumulated;
			if (timer !== undefined) return;
			const wait = lastEmittedAt + PARTIAL_INTERVAL_MS - Date.now();
			if (wait <= 0) emit();
			else timer = setTimeout(emit, wait);
		},
		stop: () => {
			if (timer !== undefined) clearTimeout(timer);
		},
	};
};

export interface GenerateWordCompletionParams
	extends Omit<GenerationInput, "lang"> {
	generator: MeaningGenerator;
	// 出力言語。省略時は 'ja'。
	lang?: string;
	onPartial?: (meanings: PartialGeneratedMeaning[]) => void;
	signal?: AbortSignal;
	retry?: RetryOptions;
}

// 単語の意味を生成する。パース + Zod 検証まで含めてリトライする
// （不正な出力は再試行の対象）。
export async function generateWordCompletion({
	generator,
	onPartial,
	signal,
	retry,
	lang = "ja",
	...rest
}: GenerateWordCompletionParams): Promise<WordCompletionResult> {
	const input = { ...rest, lang };
	return withRetry(
		async () => {
			const partial = onPartial ? createPartialEmitter(onPartial) : null;
			let text = "";
			try {
				for await (const delta of generator.stream(input, { signal })) {
					signal?.throwIfAborted();
					text += delta;
					partial?.update(text);
				}
			} finally {
				partial?.stop();
			}
			const result = WordCompletionResultSchema.parse(
				JSON.parse(stripCodeFence(text)),
			);
			return WordCompletionResultSchema.parse({
				meanings: clampMeanings(result.meanings),
			});
		},
		{ attempts: generator.maxAttempts, ...retry },
	);
}
