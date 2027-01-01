// Server-Sent Events の読み取り。
// ブラウザ・Workers・React Native で同じものを使えるよう、
// 標準の ReadableStream と TextDecoder だけに依存する。

// ストリームの終わりを知らせる慣習の値。JSON ではないので読み飛ばす。
const DONE_MARKER = "[DONE]";

// 各イベントの data を JSON として順に返す。
// 空行まで届かなかった末尾のイベントは、途中で切れたものとして捨てる。
// 途中で読むのをやめると、ストリームもキャンセルする。
export async function* parseSSE(
	stream: ReadableStream<Uint8Array>,
): AsyncGenerator<unknown, void, undefined> {
	const reader = stream.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	let dataLines: string[] = [];
	let finished = false;

	try {
		while (!finished) {
			const { done, value } = await reader.read();
			finished = done;
			buffer += done
				? decoder.decode()
				: decoder.decode(value, { stream: true });

			// 末尾の CR は CRLF の前半かもしれないので、次のチャンクまで持ち越す
			const heldBack = !done && buffer.endsWith("\r") ? "\r" : "";
			const lines = buffer
				.slice(0, buffer.length - heldBack.length)
				.split(/\r\n|\r|\n/);
			buffer = (lines.pop() ?? "") + heldBack;

			for (const line of lines) {
				if (line === "") {
					const data = dataLines.join("\n");
					dataLines = [];
					if (data !== "" && data !== DONE_MARKER) {
						yield JSON.parse(data) as unknown;
					}
				} else if (line === "data" || line.startsWith("data:")) {
					// "data:" の直後の空白1つは区切りで、値に含めない
					dataLines.push(line.slice(5).replace(/^ /, ""));
				}
				// event / id / retry とコメント行は使わない
			}
		}
	} finally {
		if (!finished) {
			await reader.cancel().catch(() => {});
		}
		reader.releaseLock();
	}
}
