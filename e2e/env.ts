import * as path from "node:path";

// 手元の dev（8787 / 3000）と重ならない専用のポート。
export const API_PORT = Number(process.env.E2E_API_PORT || 8801);
export const WEB_PORT = Number(process.env.E2E_WEB_PORT || 3801);
export const API_URL = `http://localhost:${API_PORT}`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;

// API に渡す環境変数。データは実行のたびに作り直す専用の場所に置く。
export const API_ENV = {
	PORT: String(API_PORT),
	LOCAL_DATA_DIR: path.resolve(__dirname, ".data", String(API_PORT)),
	WEB_ORIGIN: WEB_URL,
	FAKE_AI_DELAY_MS: "300",
	// 手元の NODE_ENV が development / test だと、better-auth が全員を同じ IP とみなして
	// 登録の回数制限をかけるので、どちらでもない値にする
	NODE_ENV: "e2e",
};
