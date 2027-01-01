import { describe, expect, it } from "vitest";
import { advancePace, FINISH_MS, INITIAL_PACE } from "./pace";

const FRAME = 1000 / 60;

const run = (total: number, remainingMs: number | null, frames: number) => {
	let pace = INITIAL_PACE;
	let written = 0;
	const steps: number[] = [];
	for (let i = 0; i < frames; i += 1) {
		const left =
			remainingMs === null ? null : Math.max(remainingMs - i * FRAME, 0);
		const step = advancePace(pace, total - written, FRAME, left);
		pace = step.pace;
		written += step.count;
		steps.push(step.count);
	}
	return { written, steps };
};

describe("advancePace", () => {
	it("書き終わりが分かれば、決めた時間内に全部を書く", () => {
		const frames = Math.ceil(FINISH_MS / FRAME) + 1;
		expect(run(600, FINISH_MS, frames).written).toBe(600);
	});

	it("少ししか無くても、止まらずに進み続ける", () => {
		expect(run(10, null, 30).written).toBe(10);
	});

	it("溜まるほど速く書き、一度に全部は出さない", () => {
		const small = run(20, null, 6).written;
		const large = run(400, null, 6).written;
		expect(large).toBeGreaterThan(small);
		expect(large).toBeLessThan(100);
	});

	it("書くものが無ければ何もしない", () => {
		expect(advancePace(INITIAL_PACE, 0, FRAME, null).count).toBe(0);
	});
});
