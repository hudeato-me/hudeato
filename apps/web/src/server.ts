import handler, { createServerEntry } from "@tanstack/react-start/server-entry";

// Cloudflare Workers 上（プレビューと本番）では、`/api/*` を Service Binding で API Worker に渡す。
// ブラウザから見て Web と API が同じオリジンになるので、CORS やサードパーティ Cookie の制限を受けない。
// ローカル開発（vite dev）ではバインディングが無いので素通しし、API には :8787 へ直接つなぐ。
type ApiServiceBinding = { fetch: (request: Request) => Promise<Response> };

const readApiBinding = (workerEnv: unknown): ApiServiceBinding | null => {
	if (typeof workerEnv !== "object" || workerEnv === null || !("API" in workerEnv)) {
		return null;
	}
	const binding = (workerEnv as { API: unknown }).API;
	if (typeof binding !== "object" || binding === null || !("fetch" in binding)) {
		return null;
	}
	return binding as ApiServiceBinding;
};

// API Worker は公開 URL を持たないので、外からの生存確認（/health）もここを通す
const isApiRequest = (request: Request): boolean => {
	const { pathname } = new URL(request.url);
	return pathname.startsWith("/api/") || pathname === "/health" || pathname.startsWith("/health/");
};

export default createServerEntry({
	// Workers ランタイムは fetch(request, env, ctx) で呼ぶ。2番目の引数から API のバインディングを取り出す。
	fetch(...args: Parameters<typeof handler.fetch>) {
		const [request, workerEnv] = args as unknown as [Request, unknown];
		const apiBinding = readApiBinding(workerEnv);
		if (apiBinding && isApiRequest(request)) {
			return apiBinding.fetch(request);
		}
		return handler.fetch(...args);
	},
});
