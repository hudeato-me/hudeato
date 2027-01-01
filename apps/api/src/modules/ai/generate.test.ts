import { afterEach, describe, expect, it, vi } from "vitest";
import {
	clampMeanings,
	generateWordCompletion,
	toPartialMeanings,
} from "./generate";
import { buildMeaningPrompt, type MeaningGenerator } from "./generator";

// 決めた間隔で差分を返す生成元
const timedGenerator = (
	deltas: string[],
	intervalMs: number,
): MeaningGenerator => ({
	maxAttempts: 1,
	async *stream() {
		for (const delta of deltas) {
			yield delta;
			await new Promise((resolve) => setTimeout(resolve, intervalMs));
		}
	},
});

afterEach(() => {
	vi.useRealTimers();
});

describe("clampMeanings", () => {
	it("語義は3つまで、各項目は上限の長さに収め、空欄は null にする", () => {
		const result = clampMeanings([
			{ meaning: `  ${"長".repeat(1000)}  `, example: "", synonym: " a " },
			{ meaning: "   " },
			{ meaning: "二" },
			{ meaning: "三" },
			{ meaning: "四" },
		]);

		expect(result.map((m) => m.meaning.slice(0, 1))).toEqual(["長", "二", "三"]);
		expect(result[0].meaning).toHaveLength(300);
		expect(result[0].example).toBeNull();
		expect(result[0].synonym).toBe("a");
	});
});

describe("toPartialMeanings", () => {
	it("書きかけの JSON から、届いた項目だけを取り出す", () => {
		expect(
			toPartialMeanings(
				'{"meanings":[{"meaning":"はかない","partOfSpeech":null,"exam',
			),
		).toEqual([{ meaning: "はかない", partOfSpeech: null }]);
		expect(toPartialMeanings('{"meanings":[{')).toEqual([]);
		expect(toPartialMeanings("")).toEqual([]);
	});
});

describe("generateWordCompletion の途中経過", () => {
	it("累積のスナップショットを間引いて送り、止まったら追いつく", async () => {
		vi.useFakeTimers();
		const snapshots: string[] = [];
		const promise = generateWordCompletion({
			generator: timedGenerator(
				['{"meanings":[{"meaning":"あ', "い", "う", "え", '"}]}'],
				25,
			),
			word: "x",
			onPartial: (meanings) => snapshots.push(meanings[0].meaning ?? ""),
		});

		await vi.runAllTimersAsync();
		await promise;

		// 25ms ごとの差分5つは 60ms 間隔（0 / 60 / 120ms）にまとまる。各回は差分ではなく全体
		expect(snapshots).toEqual(["あ", "あいう", "あいうえ"]);
	});
});

describe("buildMeaningPrompt", () => {
	it("言葉と補足の文脈を入れ、語義の数を絞る", () => {
		const prompt = buildMeaningPrompt({
			word: "bank",
			lang: "ja",
			prompt: " 川辺の文脈で ",
		});

		expect(prompt).toContain("言葉「bank」の語義");
		expect(prompt).toContain("最大3つ");
		expect(prompt).toContain("川辺の文脈で");
	});
});
