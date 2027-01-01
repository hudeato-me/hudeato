import { describe, expect, it, vi } from "vitest";
import { parseSSE } from "./sse";

// 指定した区切りのままチャンクを流すストリーム
const streamOf = (
	chunks: Array<string | Uint8Array>,
	cancel?: () => void,
) => {
	const encoder = new TextEncoder();
	let index = 0;
	return new ReadableStream<Uint8Array>({
		pull(controller) {
			if (index >= chunks.length) {
				controller.close();
				return;
			}
			const chunk = chunks[index++];
			controller.enqueue(
				typeof chunk === "string" ? encoder.encode(chunk) : chunk,
			);
		},
		cancel,
	});
};

const collect = async (stream: ReadableStream<Uint8Array>) => {
	const events: unknown[] = [];
	for await (const event of parseSSE(stream)) events.push(event);
	return events;
};

describe("parseSSE", () => {
	it("イベントごとの data を JSON にして順に返す", async () => {
		const events = await collect(
			streamOf(['data: {"a":1}\n\ndata: {"a":2}\n\n']),
		);
		expect(events).toEqual([{ a: 1 }, { a: 2 }]);
	});

	it("チャンクがどこで切れても同じ結果になる（日本語の途中や CRLF の間も含む）", async () => {
		for (const newline of ["\n", "\r\n", "\r"]) {
			const source = `data: {"意味":"短命な"}${newline}${newline}data: 2${newline}${newline}`;
			const bytes = new TextEncoder().encode(source);
			for (let cut = 1; cut < bytes.length; cut++) {
				const events = await collect(
					streamOf([bytes.slice(0, cut), bytes.slice(cut)]),
				);
				expect(events, `${JSON.stringify(newline)} ${cut}`).toEqual([
					{ 意味: "短命な" },
					2,
				]);
			}
		}
	});

	it("複数行の data をつなぎ、コメントと data 以外の行は無視する", async () => {
		const events = await collect(
			streamOf([
				': ping\n\nevent: partial\nid: 1\ndata: {"a":\ndata:1}\n\nretry: 10\n\n',
			]),
		);
		expect(events).toEqual([{ a: 1 }]);
	});

	it("[DONE] は読み飛ばし、空行まで届かなかった末尾は捨てる", async () => {
		const events = await collect(
			streamOf(['data: 1\n\ndata: [DONE]\n\ndata: {"trunc']),
		);
		expect(events).toEqual([1]);
	});

	it("壊れた JSON のイベントは例外にする", async () => {
		await expect(collect(streamOf(["data: {oops}\n\n"]))).rejects.toThrow(
			SyntaxError,
		);
	});

	it("途中で読むのをやめるとストリームをキャンセルする", async () => {
		const cancel = vi.fn();
		const stream = streamOf(["data: 1\n\n", "data: 2\n\n"], cancel);
		for await (const event of parseSSE(stream)) {
			expect(event).toBe(1);
			break;
		}
		expect(cancel).toHaveBeenCalledOnce();
		expect(stream.locked).toBe(false);
	});

	it("ストリームの失敗はそのまま伝える", async () => {
		const stream = new ReadableStream<Uint8Array>({
			start(controller) {
				controller.error(new Error("connection lost"));
			},
		});
		await expect(collect(stream)).rejects.toThrow("connection lost");
	});
});
