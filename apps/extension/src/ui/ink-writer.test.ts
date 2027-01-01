import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInkWriter } from "./ink-writer";

// 書き込み先と同じ形だけを持つ、簡単な要素
const createElement = () => {
	let chunks: { textContent: string }[] = [];
	return {
		className: "",
		get textContent() {
			return chunks.map((chunk) => chunk.textContent).join("");
		},
		set textContent(text: string) {
			chunks = text ? [{ textContent: text }] : [];
		},
		append(chunk: { textContent: string }) {
			chunks.push(chunk);
		},
	};
};

const target = () => createElement() as unknown as HTMLElement;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "performance"] });
	vi.stubGlobal("document", { createElement });
	vi.stubGlobal("requestAnimationFrame", (draw: (now: number) => void) =>
		setTimeout(() => draw(performance.now()), 16),
	);
	vi.stubGlobal("cancelAnimationFrame", clearTimeout);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("createInkWriter", () => {
	it("書き足しが続いても、先に書いた文字は消えない", () => {
		const writer = createInkWriter({ reducedMotion: () => false });
		const element = target();
		const full = "一生に一度の出会いと考え、その時を大切にすること";
		let longest = 0;
		// 1コマずつ進めて、いつ見ても本文の先頭から続いていることを確かめる
		const watch = (frames: number) => {
			for (let frame = 0; frame < frames; frame += 1) {
				vi.advanceTimersByTime(16);
				const written = element.textContent!;
				expect(full.startsWith(written)).toBe(true);
				expect(written.length).toBeGreaterThanOrEqual(longest);
				longest = written.length;
			}
		};

		// 短い本文を書き終えた直後（墨が乾く前）に、続きが届く
		writer.set([{ element, text: full.slice(0, 3) }], false);
		watch(8);
		writer.set([{ element, text: full.slice(0, 14) }], false);
		watch(40);
		writer.set([{ element, text: full }], true);
		watch(60);

		expect(element.textContent).toBe(full);
	});

	it("書き終わりが届いたら、全部を書き切る", () => {
		const writer = createInkWriter({ reducedMotion: () => false });
		const first = target();
		const second = target();
		writer.set(
			[
				{ element: first, text: "はかない".repeat(30) },
				{ element: second, text: "Fame is ephemeral." },
			],
			true,
		);
		vi.advanceTimersByTime(1000);
		expect(first.textContent).toBe("はかない".repeat(30));
		expect(second.textContent).toBe("Fame is ephemeral.");
	});

	it("内容が差し替わったら、書いた分も合わせる", () => {
		const writer = createInkWriter({ reducedMotion: () => false });
		const element = target();
		writer.set([{ element, text: "abcdef" }], false);
		vi.advanceTimersByTime(500);
		writer.set([{ element, text: "xy" }], true);
		vi.advanceTimersByTime(500);
		expect(element.textContent).toBe("xy");
	});

	it("動きを減らす設定と、すぐ見せる指定では、一度に出す", () => {
		const reduced = createInkWriter({ reducedMotion: () => true });
		const element = target();
		reduced.set([{ element, text: "abc" }], true);
		expect(element.textContent).toBe("abc");

		const instant = createInkWriter({ reducedMotion: () => false });
		const other = target();
		instant.set([{ element: other, text: "abc" }], true, true);
		expect(other.textContent).toBe("abc");
	});
});
