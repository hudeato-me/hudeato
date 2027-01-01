import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import { API_ENV, API_URL, WEB_PORT, WEB_URL } from "./env";

// ブラウザが用意済みの環境ではそれを使い、なければ Playwright の既定を使う。
// 別の場所にあるときは PW_CHROMIUM_PATH で指定する。
const PREINSTALLED_CHROMIUM = "/opt/pw-browsers/chromium";
const executablePath =
	process.env.PW_CHROMIUM_PATH ||
	(existsSync(PREINSTALLED_CHROMIUM) ? PREINSTALLED_CHROMIUM : undefined);

export default defineConfig({
	testDir: "./tests",
	// アプリの画面は playwright.app.config.ts で確かめる
	testIgnore: "mobile-*.spec.ts",
	outputDir: "./test-results/web",
	globalSetup: "./global-setup.ts",
	fullyParallel: true,
	workers: 2,
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? [["list"], ["github"]] : "list",
	// web は vite dev なので、初回の表示は変換のぶん時間がかかる
	timeout: 60_000,
	expect: { timeout: 15_000 },
	use: {
		baseURL: WEB_URL,
		launchOptions: { executablePath },
		screenshot: "only-on-failure",
		trace: "off",
	},
	projects: [
		{ name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
		{
			name: "mobile",
			use: {
				viewport: { width: 390, height: 844 },
				hasTouch: true,
				isMobile: true,
			},
		},
	],
	webServer: [
		{
			name: "api",
			command:
				"node -e \"require('node:fs').rmSync(process.env.LOCAL_DATA_DIR, { recursive: true, force: true })\" && pnpm --filter api dev:local",
			url: `${API_URL}/health`,
			env: API_ENV,
			reuseExistingServer: false,
			timeout: 60_000,
		},
		{
			name: "web",
			command: `pnpm --filter web dev --port ${WEB_PORT} --strictPort`,
			url: WEB_URL,
			env: { VITE_API_URL: API_URL },
			reuseExistingServer: false,
			timeout: 120_000,
		},
	],
});
