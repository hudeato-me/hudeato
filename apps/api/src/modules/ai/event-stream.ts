import type { CompletionStreamEvent } from "@hudeato/schema";

// 補完の進み具合を Server-Sent Events で送る本文。
// クライアントが切断したあとの send は捨てるので、生成側は気にせず送り続けられる。
export const createCompletionEventStream = (onDisconnect: () => void) => {
	const encoder = new TextEncoder();
	let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
	const body = new ReadableStream<Uint8Array>({
		start(streamController) {
			controller = streamController;
		},
		cancel() {
			controller = null;
			onDisconnect();
		},
	});

	return {
		body,
		send: (event: CompletionStreamEvent) => {
			controller?.enqueue(
				encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
			);
		},
		close: () => {
			controller?.close();
			controller = null;
		},
	};
};

export const EVENT_STREAM_HEADERS = {
	"Content-Type": "text/event-stream; charset=utf-8",
	// 途中の経路でまとめて送られないようにする
	"Cache-Control": "no-cache, no-transform",
	"X-Accel-Buffering": "no",
};
