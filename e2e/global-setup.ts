import { chromium, type FullConfig } from "@playwright/test";
import { API_URL, WEB_URL } from "./env";

// 主な画面と、画面の中で後から読み込まれる面
const WARMUP_PATHS = ["/", "/login", "/dashboard", "/list", "/study", "/cards", "/quiz", "/browse", "/settings", "/capture", "/onboarding"];

/**
 * web は vite dev なので、初めて使う依存が見つかると最適化し直して画面を読み直す。
 * テストの途中で読み直されると操作が失われるため、先に一通り開いて済ませておく。
 */
export default async function globalSetup(config: FullConfig) {
	const browser = await chromium.launch(config.projects[0].use.launchOptions);
	const context = await browser.newContext({ baseURL: WEB_URL });
	// 外部のフォントなどを待たない
	await context.route(
		(url) => !["localhost", "127.0.0.1"].includes(url.hostname),
		(route) => route.abort(),
	);
	const page = await context.newPage();
	const open = async (path: string) => {
		await page.goto(path);
		await page.waitForLoadState("networkidle");
	};

	await open("/");
	await open("/login");
	const response = await context.request.post(`${API_URL}/api/auth/sign-up/email`, {
		headers: { origin: WEB_URL },
		data: { email: `warmup-${Date.now()}@example.com`, password: "password1234", name: "warmup" },
	});
	if (!response.ok()) throw new Error(`準備の登録に失敗しました: ${response.status()}`);
	for (const path of WARMUP_PATHS) await open(path);
	await browser.close();
}
