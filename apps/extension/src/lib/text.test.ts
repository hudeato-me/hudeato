import { describe, expect, it } from "vitest";
import { looksLikeWord, normalizeWord } from "./text";

describe("normalizeWord", () => {
	it("前後の空白・改行と句読点を落とす", () => {
		expect(normalizeWord("  ephemeral, \n")).toBe("ephemeral");
		expect(normalizeWord("「木漏れ日」。")).toBe("木漏れ日");
		expect(normalizeWord("(serendipity)")).toBe("serendipity");
		expect(normalizeWord("petrichor.")).toBe("petrichor");
	});

	it("間の改行は空白1つにする", () => {
		expect(normalizeWord("break the\n  ice")).toBe("break the ice");
	});

	it("省略のピリオドと、言葉の中の記号は残す", () => {
		expect(normalizeWord("U.S.")).toBe("U.S.");
		expect(normalizeWord("state-of-the-art")).toBe("state-of-the-art");
		expect(normalizeWord("don't")).toBe("don't");
		expect(normalizeWord("C++")).toBe("C++");
	});

	it("記号だけの選択は、そのまま返す", () => {
		expect(normalizeWord("…")).toBe("…");
	});

	it("合成できる文字は NFC にそろえる", () => {
		expect(normalizeWord("か\u3099")).toBe("が");
	});
});

describe("looksLikeWord", () => {
	it("短い言葉や言い回しには、ボタンを出す", () => {
		expect(looksLikeWord("ephemeral")).toBe(true);
		expect(looksLikeWord("一期一会")).toBe(true);
		expect(looksLikeWord("break the ice")).toBe(true);
	});

	it("段落や記号だけの選択には出さない", () => {
		expect(looksLikeWord("a".repeat(61))).toBe(false);
		expect(looksLikeWord("one\ntwo")).toBe(false);
		expect(looksLikeWord("one two three four five six seven eight nine")).toBe(
			false,
		);
		expect(looksLikeWord("   ")).toBe(false);
		expect(looksLikeWord("——")).toBe(false);
	});
});
