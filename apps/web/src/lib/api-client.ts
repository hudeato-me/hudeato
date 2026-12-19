import type { AppType } from "api";
import { hc } from "hono/client";
import { loginSearchFor } from "~/lib/login-redirect";

const baseURL = typeof window !== "undefined" ? `http://${window.location.hostname}:8787` : "http://localhost:8787";

export const client = hc<AppType>(baseURL, {
	// webとapiでポートが違くてもbetter-authがCookieセッションを使えるように設定
	init: { credentials: "include" },

	// 401を一括キャッチしてログイン画面へリダイレクト
	// protectedMiddleware関数で帰ってくる401をキャッチしてリダイレクトさせるための処理
	fetch: async (input: RequestInfo | URL, requestInit?: RequestInit) => {
		const res = await fetch(input, requestInit);
		if (res.status === 401) {
			console.error("セッションが切れました。ログイン画面に戻ります。");
			// ログイン後に今のページへ戻れるよう、戻り先を渡す
			const { pathname, search, hash } = window.location;
			const loginSearch = new URLSearchParams(loginSearchFor(pathname + search + hash)).toString();
			window.location.href = loginSearch ? `/login?${loginSearch}` : "/login";
		}
		return res;
	},
});
