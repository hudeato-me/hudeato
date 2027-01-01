import { describe, expect, it } from "vitest";
import { SPRING_PAPER, springSamples } from "./motion";

describe("springSamples", () => {
	it("0 から始まり、わずかに行き過ぎて 1 に収まる", () => {
		const samples = springSamples(SPRING_PAPER);
		expect(samples[0]).toBe(0);
		expect(samples.at(-1)).toBe(1);
		const peak = Math.max(...samples);
		expect(peak).toBeGreaterThan(1.01);
		expect(peak).toBeLessThan(1.06);
		// 400ms 以内に収まる
		expect(samples.length).toBeLessThan(25);
	});
});
