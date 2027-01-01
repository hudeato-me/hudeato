import { describe, expect, it } from "vitest";
import { parsePartialJson } from "./partial-json";

const complete = {
	meanings: [
		{
			meaning: '短命な "はかない"\n儚い\\',
			partOfSpeech: "形容詞",
			phonetic: "/ɪˈfem(ə)rəl/",
			example: "絵文字😀と\tタブ",
			synonym: null,
		},
		{ meaning: "一時的な", numbers: [0, -1.5, 2e3, true, false] },
	],
};

describe("parsePartialJson", () => {
	it("完全な JSON は JSON.parse と同じ値になる", () => {
		for (const source of [
			JSON.stringify(complete),
			JSON.stringify(complete, null, 2),
			'"\\u3042\\/"',
			"[]",
			"{}",
			"12",
		]) {
			expect(parsePartialJson(source)).toEqual(JSON.parse(source));
		}
	});

	it("どこで切れても例外にならず、読めた分は後から変わらずに伸びる", () => {
		const source = JSON.stringify(complete);
		let previousLength = 0;
		for (let end = 0; end <= source.length; end++) {
			const value = parsePartialJson(source.slice(0, end)) as
				| { meanings?: Array<{ meaning?: string }> }
				| undefined;
			const first = value?.meanings?.[0]?.meaning ?? "";
			expect(complete.meanings[0].meaning.startsWith(first)).toBe(true);
			expect(first.length).toBeGreaterThanOrEqual(previousLength);
			previousLength = first.length;
		}
	});

	it("書きかけの文字列・配列・オブジェクトはそこまでで閉じる", () => {
		expect(parsePartialJson('{"meanings":[{"meaning":"短命')).toEqual({
			meanings: [{ meaning: "短命" }],
		});
		expect(parsePartialJson('{"meanings":[')).toEqual({ meanings: [] });
		expect(parsePartialJson('{"meanings":[{')).toEqual({ meanings: [{}] });
	});

	it("値の無いキーと、書きかけのキー・リテラル・エスケープは捨てる", () => {
		for (const source of [
			'{"a":"x",',
			'{"a":"x","b',
			'{"a":"x","b"',
			'{"a":"x","b":',
			'{"a":"x","b":nu',
			'{"a":"x","b":-',
		]) {
			expect(parsePartialJson(source), source).toEqual({ a: "x" });
		}
		expect(parsePartialJson('"ab\\')).toBe("ab");
		expect(parsePartialJson('"ab\\u30')).toBe("ab");
		// サロゲートペアの前半だけは出さない
		expect(parsePartialJson('"ab\\ud83d')).toBe("ab");
		expect(parsePartialJson('"ab\ud83d')).toBe("ab");
	});

	it("何も読めなければ undefined", () => {
		for (const source of ["", "  \n", "tru", "-", "hello", "}"]) {
			expect(parsePartialJson(source), source).toBeUndefined();
		}
	});

	it("壊れた箇所の手前までを返す", () => {
		expect(parsePartialJson('{"a":1 "b":2}')).toEqual({ a: 1 });
		expect(parsePartialJson("[1,,2]")).toEqual([1]);
		expect(parsePartialJson('{"a":1} 余分')).toEqual({ a: 1 });
	});

	it("__proto__ というキーでプロトタイプを書き換えない", () => {
		const value = parsePartialJson('{"__proto__":{"polluted":true}}') as object;
		expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
		expect(Object.keys(value)).toEqual(["__proto__"]);
	});
});
