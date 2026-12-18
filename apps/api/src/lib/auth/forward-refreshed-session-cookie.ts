import type { Context } from "hono";

/**
 * auth.api.getSession({ returnHeaders: true }) の結果から、better-auth が
 * セッションを延長したときに出す Set-Cookie をレスポンスへ引き継ぎ、セッションを返す。
 *
 * auth.api.getSession を API ルートのミドルウェアから直接呼ぶと、延長した
 * 新しい Cookie が捨てられる。サーバ側のセッションだけ延長され、ブラウザの
 * Cookie はログイン時の期限のまま切れてしまうため、ここで必ず転送する。
 */
export function forwardRefreshedSessionCookie<TSession>(
	c: Context,
	sessionResult: { headers: Headers; response: TSession },
): TSession {
	for (const setCookie of sessionResult.headers.getSetCookie()) {
		c.header("Set-Cookie", setCookie, { append: true });
	}
	return sessionResult.response;
}
