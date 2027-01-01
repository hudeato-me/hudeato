import { describe, expect, it } from "vitest";
import { detectTtsLang } from "./tts-lang";

describe("detectTtsLang", () => {
	it("日本語の文字が1つでもあれば ja", () => {
		expect(detectTtsLang("木漏れ日")).toBe("ja");
		expect(detectTtsLang("ﾆｭｱﾝｽ")).toBe("ja");
		expect(detectTtsLang("run の過去形")).toBe("ja");
	});

	it("日本語の文字が無ければ en", () => {
		expect(detectTtsLang("serendipity")).toBe("en");
		expect(detectTtsLang("café au lait")).toBe("en");
	});
});
