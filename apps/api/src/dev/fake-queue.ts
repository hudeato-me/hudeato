import type { MessageBatch, Queue } from "@cloudflare/workers-types";

// ローカル開発用の Queues。send されたメッセージを少し遅らせて consumer に渡す。
// 配信は1件ずつ。ack も retry もせず consumer が正常に終われば ack とみなし、
// 例外を投げれば再配信する（本番と同じ扱い）。

export interface LocalQueueOptions<T> {
	consume: (batch: MessageBatch<T>) => Promise<void>;
	delayMs?: number;
	retryDelayMs?: number;
	// wrangler.toml の max_retries に合わせる
	maxRetries?: number;
}

export const createLocalQueue = <T>({
	consume,
	delayMs = 500,
	retryDelayMs = 1000,
	maxRetries = 3,
}: LocalQueueOptions<T>): Queue<T> => {
	const deliver = async (id: string, body: T, attempts: number) => {
		let outcome: "ack" | "retry" | null = null;
		const message = {
			id,
			timestamp: new Date(),
			body,
			attempts,
			ack: () => {
				outcome ??= "ack";
			},
			retry: () => {
				outcome ??= "retry";
			},
		};
		const batch = {
			queue: "word-completion",
			messages: [message],
			ackAll: message.ack,
			retryAll: message.retry,
		} as unknown as MessageBatch<T>;

		try {
			await consume(batch);
		} catch (error) {
			console.error("queue consumer failed", error);
			outcome ??= "retry";
		}
		if (outcome === "retry" && attempts <= maxRetries) {
			setTimeout(() => void deliver(id, body, attempts + 1), retryDelayMs);
		}
	};

	const send = async (body: T) => {
		// 本番と同じく JSON にして渡す（送った側の後からの変更が届かないように）
		const copy = JSON.parse(JSON.stringify(body)) as T;
		setTimeout(() => void deliver(crypto.randomUUID(), copy, 1), delayMs);
	};

	const queue = {
		send,
		sendBatch: async (messages: Iterable<{ body: T }>) => {
			for (const message of messages) await send(message.body);
		},
	};
	return queue as unknown as Queue<T>;
};
