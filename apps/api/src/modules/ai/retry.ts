// 一時的な失敗(5xx/レート制限)や不正な出力に対し指数バックオフする。
export interface RetryOptions {
	attempts?: number;
	baseDelayMs?: number;
}
const DEFAULT_RETRY: Required<RetryOptions> = { attempts: 3, baseDelayMs: 300 };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function withRetry<T>(
	fn: () => Promise<T>,
	options?: RetryOptions,
): Promise<T> {
	const { attempts, baseDelayMs } = { ...DEFAULT_RETRY, ...options };
	let lastError: unknown;
	for (let i = 0; i < attempts; i++) {
		try {
			return await fn();
		} catch (error) {
			lastError = error;
			if (i < attempts - 1 && baseDelayMs > 0) {
				await sleep(baseDelayMs * 2 ** i);
			}
		}
	}
	throw lastError;
}
