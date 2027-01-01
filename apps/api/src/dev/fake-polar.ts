import type { Bindings } from "../types";

// ===========================================================================
// ローカル開発で課金を有効にするための偽の Polar。上限の画面を手元で確かめるのに使う。
// Polar への通信はこのプロセス内で答え、外には出さない。
// ===========================================================================

const POLAR_HOSTS = new Set(["api.polar.sh", "sandbox-api.polar.sh"]);

export const FAKE_POLAR_ENV = {
	POLAR_ACCESS_TOKEN: "local-polar-token",
	// この鍵で署名した通知を /api/webhooks/polar に送ると、pro に切り替えられる
	POLAR_WEBHOOK_SECRET: "local-polar-webhook-secret",
	POLAR_PRO_PRODUCT_ID: "local-pro-product",
	POLAR_SERVER: "sandbox",
} satisfies Partial<Bindings>;

// @hono/node-server が Request を差し替えるため、instanceof では Request を見分けられない
const isRequest = (input: string | URL | Request): input is Request =>
	typeof input === "object" && "method" in input;

// 解約（顧客の削除）だけは成功させる。価格や決済画面は用意できないので失敗を返す。
const respond = (method: string, url: URL): Response =>
	method === "DELETE" && url.pathname.startsWith("/v1/customers/external/")
		? new Response(null, { status: 204 })
		: Response.json({ error: "fake_polar" }, { status: 503 });

export const installFakePolar = () => {
	const realFetch = globalThis.fetch;
	globalThis.fetch = async (input, init) => {
		const url = new URL(isRequest(input) ? input.url : input);
		if (!POLAR_HOSTS.has(url.hostname)) return realFetch(input, init);
		const method = init?.method ?? (isRequest(input) ? input.method : "GET");
		return respond(method.toUpperCase(), url);
	};
};
