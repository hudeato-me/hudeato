import { createMiddleware } from "hono/factory";
import type { Bindings } from "../../types/bindings";
import { isAllowedExtensionOrigin, isAllowedWebOrigin } from "./origins";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * 状態を変えるリクエストの Origin を検査する（CSRF 対策）。
 * 拡張機能は Cookie を付けて直接呼ぶため、CORS だけでは他のサイトからの送信を止められない。
 * Origin の無いリクエストはブラウザ以外（ネイティブアプリ）なので通す。
 */
export const originGuard = createMiddleware<{ Bindings: Bindings }>(
	async (c, next) => {
		const origin = c.req.header("origin");
		if (
			SAFE_METHODS.has(c.req.method) ||
			origin === undefined ||
			origin === new URL(c.req.url).origin ||
			isAllowedWebOrigin(origin, c.env) ||
			isAllowedExtensionOrigin(origin, c.env)
		) {
			return next();
		}
		return c.json({ error: "Forbidden" }, 403);
	},
);
