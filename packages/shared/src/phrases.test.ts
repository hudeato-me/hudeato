import { describe, expect, it } from "vitest";
import {
	composeLines,
	glueCharacters,
	longestPhraseWidth,
	splitPhrases,
} from "./phrases";

const SAMPLES = [
	"避けられない、必然の",
	"あいまいな、二通り以上に取れる",
	"ことばにしなくても気持ちが伝わる",
	"立ち直りが早い、しなやかで強い",
	"（音や味が）まろやかな、落ち着いた",
	"思いがけず素敵なものに出会うこと、偶然の幸運",
	"こつこつと励む、勤勉な",
	"「花筏」という言葉は、散った花びらが水面を流れるさま。",
	"雨、静かに降る",
	"ある物事を深く考えること。\n熟考する",
	"API の応答を 200 ミリ秒以内に返す",
];
const letters = (text: string) => text.replace(/[\p{P}\p{S}\s]/gu, "");

describe("splitPhrases", () => {
	it("つなげると元の文字列になる", () => {
		for (const text of SAMPLES) {
			expect(splitPhrases(text).flat().join("")).toBe(text);
		}
	});

	it("句読点の切れ目でまとまりに分ける", () => {
		expect(splitPhrases("避けられない、必然の")).toEqual([
			["避けられない、"],
			["必然の"],
		]);
		const clauses = splitPhrases("（音や味が）まろやかな、落ち着いた").map(
			(clause) => clause.join(""),
		);
		expect(clauses).toEqual(["（音や味が）", "まろやかな、", "落ち着いた"]);
	});

	it("語の途中で分けない", () => {
		const phrases = (text: string) => splitPhrases(text).flat();
		expect(phrases("気持ちが伝わる")).toEqual(["気持ちが", "伝わる"]);
		expect(phrases("二通り以上に取れる")).toContain("取れる");
		expect(phrases("しなやかで強い")[0]).toBe("しなやかで");
		expect(phrases("こつこつと励む")[0]).toBe("こつこつと");
		expect(phrases("鮮やかな、生き生きとした")).toContain("生き生きとした");
	});

	it("1文字だけの文節と、行頭に置けない字で始まる文節を作らない", () => {
		for (const text of SAMPLES) {
			for (const phrase of splitPhrases(text).flat()) {
				expect(letters(phrase).length, `${text} / ${phrase}`).toBeGreaterThan(
					1,
				);
				expect(phrase, text).not.toMatch(/^[、。）」っゃゅょー]/);
			}
		}
	});

	it("かぎ括弧に続く助詞を、まとまりの切れ目にしない", () => {
		const clauses = splitPhrases("「花筏」という言葉は、美しい").map((clause) =>
			clause.join(""),
		);
		expect(clauses[0]).toContain("「花筏」という");
	});

	it("日本語を含まない文は分けない", () => {
		expect(splitPhrases("lasting for a very short time")).toEqual([
			["lasting for a very short time"],
		]);
	});
});

describe("glueCharacters", () => {
	it("字数を変えず、結合子を除けば元の文字列になる", () => {
		for (const text of SAMPLES) {
			const pieces = glueCharacters(text);
			expect(pieces).toHaveLength(Array.from(text).length);
			expect(pieces.join("").replaceAll("\u2060", "")).toBe(text);
		}
	});

	it("文節の切れ目には結合子を置かない", () => {
		expect(glueCharacters("気持ちが伝わる").join("")).toBe(
			"気\u2060持\u2060ち\u2060が伝\u2060わ\u2060る",
		);
	});
});

describe("composeLines", () => {
	it("まず句読点の切れ目で折る", () => {
		expect(composeLines("避けられない、必然の", 9)).toBe(
			"避けられない、\n必然の",
		);
		expect(composeLines("気持ちが伝わる", 12)).toBe("気持ちが伝わる");
		expect(composeLines("気持ちが伝わる", 5)).toBe("気持ちが\n伝わる");
	});

	it("元の改行は保つ", () => {
		expect(composeLines("熟考する。\n深く考える", 20)).toBe(
			"熟考する。\n深く考える",
		);
	});

	it("いちばん長い文節の幅を返す", () => {
		expect(longestPhraseWidth("気持ちが伝わる")).toBe(4);
		expect(longestPhraseWidth("a very short time")).toBe(0);
	});
});
