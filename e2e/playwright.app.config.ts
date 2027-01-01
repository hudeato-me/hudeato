import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import * as path from "node:path";
import { API_ENV } from "./env";

// アプリ（apps/mobile）の web 版を書き出して配り、画面の流れを確かめる。
const API_PORT = Number(process.env.E2E_APP_API_PORT || 8802);
const APP_PORT = Number(process.env.E2E_APP_PORT || 3802);
const API_URL = `http://localhost:${API_PORT}`;
const APP_URL = `http://localhost:${APP_PORT}`;
process.env.E2E_APP_API_URL = API_URL;
process.env.E2E_APP_URL = APP_URL;

const PREINSTALLED_CHROMIUM = "/opt/pw-browsers/chromium";
const executablePath =
	process.env.PW_CHROMIUM_PATH ||
	(existsSync(PREINSTALLED_CHROMIUM) ? PREINSTALLED_CHROMIUM : undefined);

export default defineConfig({
	testDir: "./tests",
	testMatch: "mobile-*.spec.ts",
	outputDir: "./test-results/app",
	fullyParallel: true,
	workers: 2,
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? [["list"], ["github"]] : "list",
	timeout: 60_000,
	expect: { timeout: 15_000 },
	use: {
		baseURL: APP_URL,
		viewport: { width: 390, height: 844 },
		launchOptions: { executablePath },
		screenshot: "only-on-failure",
		trace: "off",
	},
	webServer: [
		{
			name: "api",
			command: "pnpm --filter api dev:local",
			url: `${API_URL}/health`,
			env: {
				...API_ENV,
				PORT: String(API_PORT),
				LOCAL_DATA_DIR: path.resolve(__dirname, ".data", `app-${API_PORT}`),
				WEB_ORIGIN: APP_URL,
			},
			reuseExistingServer: false,
			timeout: 60_000,
		},
		{
			name: "app",
			command: `pnpm --filter mobile exec expo export --platform web --clear --output-dir ../../e2e/.data/app-dist && node serve-app.mjs .data/app-dist ${APP_PORT}`,
			url: APP_URL,
			env: {
				EXPO_PUBLIC_API_URL: API_URL,
				EXPO_PUBLIC_WEB_URL: APP_URL,
				EXPO_NO_TELEMETRY: "1",
				CI: "1",
			},
			reuseExistingServer: false,
			timeout: 300_000,
		},
	],
});
