import type { GeneratedMeaning } from "@hudeato/schema";

// 偽の AI とシードが使う辞書の1語義。項目の順は、生成の出力順に合わせる。
export const sense = (
	meaning: string,
	partOfSpeech: string,
	phonetic: string,
	example: string,
	collocation: string,
	synonym: string,
	etymology: string,
): GeneratedMeaning => ({
	meaning,
	partOfSpeech,
	phonetic,
	example,
	collocation,
	synonym,
	etymology,
});
