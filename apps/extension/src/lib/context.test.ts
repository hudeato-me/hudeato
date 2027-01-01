import { describe, expect, it } from "vitest";
import { buildSource, extractSentence, toSourceUrl } from "./context";

const around = (text: string, word: string, options?: { keepNewlines?: boolean }) => {
	const start = text.indexOf(word);
	return extractSentence(text, { start, end: start + word.length }, options);
};

describe("extractSentence", () => {
	it("英語の文の中から、選んだ言葉を含む一文を返す", () => {
		const text =
			"The garden was quiet. Fame is ephemeral, she said. Nobody answered.";
		expect(around(text, "ephemeral")).toBe("Fame is ephemeral, she said.");
	});

	it("日本語の文を句点で区切る", () => {
		const text = "朝の森を歩いた。木漏れ日が道に揺れていた。風は冷たかった。";
		expect(around(text, "木漏れ日")).toBe("木漏れ日が道に揺れていた。");
	});

	it("整形のための改行は、文の切れ目にしない", () => {
		const text = "  The light was\n\t  ephemeral and soft. Then it rained.";
		expect(around(text, "ephemeral")).toBe("The light was ephemeral and soft.");
	});

	it("改行に意味があるときは、行で区切る", () => {
		const text = "first line\nsecond petrichor line\nthird";
		expect(around(text, "petrichor", { keepNewlines: true })).toBe(
			"second petrichor line",
		);
	});

	it("2文にまたがる選択は、両方を含める", () => {
		const text = "One is here. Two is there. Three.";
		const start = text.indexOf("here");
		const end = text.indexOf("Two") + 3;
		expect(extractSentence(text, { start, end })).toBe(
			"One is here. Two is there.",
		);
	});

	it("長い文は、選んだ言葉が残るように切り詰める", () => {
		const text = `${"word ".repeat(100)}petrichor ${"tail ".repeat(100)}`;
		const sentence = around(text, "petrichor")!;
		expect(sentence).toContain("petrichor");
		expect(sentence.startsWith("…")).toBe(true);
		expect(sentence.endsWith("…")).toBe(true);
		expect(sentence.length).toBeLessThanOrEqual(202);
	});

	it("範囲がおかしければ null", () => {
		expect(extractSentence("abc", { start: 5, end: 7 })).toBeNull();
	});
});

describe("toSourceUrl", () => {
	it("追跡用の値と秘密らしい値を落とす", () => {
		expect(
			toSourceUrl(
				"https://user:pass@example.com/a?id=1&utm_source=x&access_token=y&fbclid=z",
			),
		).toBe("https://example.com/a?id=1");
	});

	it("見出しへの位置は残し、トークンを含むハッシュは落とす", () => {
		expect(toSourceUrl("https://example.com/a#section-2")).toBe(
			"https://example.com/a#section-2",
		);
		expect(toSourceUrl("https://example.com/a#access_token=abc")).toBe(
			"https://example.com/a",
		);
	});

	it("http(s) 以外は残さない", () => {
		expect(toSourceUrl("file:///home/me/secret.html")).toBeNull();
		expect(toSourceUrl("chrome://extensions")).toBeNull();
		expect(toSourceUrl(undefined)).toBeNull();
	});
});

describe("buildSource", () => {
	it("一文・ページ名・URL の順に並べる", () => {
		expect(
			buildSource({
				word: "ephemeral",
				sentence: "Fame is ephemeral.",
				title: "  Quiet\n Garden ",
				url: "https://example.com/garden",
			}),
		).toBe("「Fame is ephemeral.」\nQuiet Garden\nhttps://example.com/garden");
	});

	it("一文が言葉そのものなら省く", () => {
		expect(
			buildSource({
				word: "ephemeral",
				sentence: "ephemeral",
				url: "https://example.com/",
			}),
		).toBe("https://example.com/");
	});

	it("何も無ければ null", () => {
		expect(buildSource({ word: "a" })).toBeNull();
	});
});
