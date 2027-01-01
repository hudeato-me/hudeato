import { describe, expect, it } from "vitest";
import { parseContentMessage, parseSlipCommand } from "./validate";

describe("メッセージの検証", () => {
	it("決めた形だけを受け付ける", () => {
		expect(
			parseContentMessage({
				type: "collect",
				capture: { text: "a", sentence: null },
				anchor: null,
				renderHere: true,
			}),
		).not.toBeNull();
		expect(parseSlipCommand({ type: "undo" })).toEqual({ type: "undo" });
	});

	it("知らない操作や大きすぎる値は捨てる", () => {
		expect(parseSlipCommand({ type: "deleteAll" })).toBeNull();
		expect(parseSlipCommand({ type: "openWeb", page: "https://evil" })).toBeNull();
		expect(
			parseContentMessage({
				type: "collect",
				capture: { text: "a".repeat(2001), sentence: null },
				anchor: null,
				renderHere: true,
			}),
		).toBeNull();
		expect(parseContentMessage(null)).toBeNull();
	});
});
