import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import * as path from "node:path";
import type { APIRequestContext, Page } from "@playwright/test";
import { API_URL, WEB_URL } from "../env";
import { expect, test } from "./helpers";

// モバイルアプリ（apps/mobile）を web に書き出して、集める・眺める・直す流れを確かめる。
// API は web と同じオリジンだけを許すので、書き出した画面を WEB_URL の応答として差し込む。

const APP_DIR = path.resolve(__dirname, "../../apps/mobile");
const BUILD_DIR = path.resolve(__dirname, "../.data/mobile-web");
const PASSWORD = "password1234";

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ context, isMobile }) => {
	test.skip(!isMobile, "モバイルアプリはスマホの幅で確かめる");
	// 差し込んだ画面は外から来た扱いになるので、手元の API への通信を許可する
	await context.grantPermissions(["local-network-access"], { origin: WEB_URL });
	await context.route(`${WEB_URL}/**`, (route) => {
		const { pathname } = new URL(route.request().url());
		const file = path.join(BUILD_DIR, decodeURIComponent(pathname));
		const isAsset = path.extname(file) !== "" && existsSync(file);
		return route.fulfill({
			path: isAsset ? file : path.join(BUILD_DIR, "index.html"),
		});
	});
});

// Playwright は第1引数に分割代入を求めるので、空でも書く
// eslint-disable-next-line no-empty-pattern
test.beforeAll(({}, testInfo) => {
	if (testInfo.project.name !== "mobile") return;
	testInfo.setTimeout(300_000);
	execFileSync(
		"npx",
		["expo", "export", "--clear", "--platform", "web", "--output-dir", BUILD_DIR],
		{
			cwd: APP_DIR,
			env: {
				...process.env,
				EXPO_PUBLIC_API_URL: API_URL,
				CI: "1",
				EXPO_NO_TELEMETRY: "1",
			},
			stdio: "ignore",
		},
	);
});

const visible = (page: Page, name: string | RegExp) =>
	page
		.getByRole("button", { name, exact: typeof name === "string" })
		.filter({ visible: true })
		.first();

// 登録して、案内の画面まで進む
const startNewUser = async (
	page: Page,
	request: APIRequestContext,
	label: string,
) => {
	const email = `mobile-${label}-${Date.now()}@example.com`;
	const response = await request.post(`${API_URL}/api/auth/sign-up/email`, {
		headers: { Origin: WEB_URL },
		data: { email, password: PASSWORD, name: label },
	});
	expect(response.ok()).toBe(true);
	await page.goto("/");
	await page.getByLabel("メールアドレス").fill(email);
	await page.getByLabel("パスワード", { exact: true }).fill(PASSWORD);
	await page.getByLabel("パスワード", { exact: true }).press("Enter");
	await expect(page.getByText("どんな言葉を集めますか")).toBeVisible();
};

const collect = async (page: Page, word: string) => {
	const input = page.getByLabel("集める言葉", { exact: true });
	await input.fill(word);
	await input.press("Enter");
	// AI（ローカルは偽物）が書き添え終わるまで待つ
	await expect(
		page.getByText(new RegExp(`「${word}」が指す`)).filter({ visible: true }),
	).not.toHaveCount(0);
};

test("案内から最初の言葉を集めると、ホームに置かれる", async ({
	page,
	request,
}) => {
	await startNewUser(page, request, "first");

	const card = visible(page, "serendipity");
	await card.click();
	await expect(visible(page, /^serendipity。/)).toBeVisible();

	await visible(page, "このセットで始める").click();
	await collect(page, "vellichor");
	await visible(page, "完了").click();

	await expect(page.getByLabel("集める言葉", { exact: true })).toHaveCount(0);
	await expect(visible(page, /^vellichor/)).toBeVisible();

	// 読み直しても案内には戻らない
	await page.reload();
	await expect(page.getByRole("tab", { name: "ホーム" })).toBeVisible();
	await expect(page.getByText("どんな言葉を集めますか")).toHaveCount(0);
});

test("集めた言葉を探して直し、削除は取り消せる", async ({ page, request }) => {
	await startNewUser(page, request, "edit");
	await visible(page, "このセットで始める").click();
	await collect(page, "apricity");

	// 同じ言葉は二重に登録しない
	await page.getByLabel("集める言葉", { exact: true }).fill("apricity");
	await expect(page.getByText("もう集めています")).toBeVisible();
	await page.getByLabel("集める言葉", { exact: true }).fill("");
	await visible(page, "完了").click();

	await page.getByRole("tab", { name: "一覧" }).click();
	await page.getByLabel("言葉と意味を探す").fill("apri");
	await visible(page, /^apricity/).click();

	await visible(page, "編集").click();
	await page
		.getByLabel("意味", { exact: true })
		.filter({ visible: true })
		.fill("木の葉の間からもれる日の光");
	await visible(page, "保存").click();
	await expect(
		page.getByText("木の葉の間からもれる日の光").filter({ visible: true }),
	).not.toHaveCount(0);

	await visible(page, /削除/).click();
	await expect(page.getByText("「apricity」を削除しました")).toBeVisible();
	await visible(page, "取り消す").click();
	await expect(visible(page, /^apricity/)).toBeVisible();
});

test("深いリンクで開くと、言葉と出会った場面が入った状態で集められる", async ({
	page,
	request,
}) => {
	await startNewUser(page, request, "link");
	await visible(page, "あとで").click();
	await expect(page.getByRole("tab", { name: "ホーム" })).toBeVisible();

	const query = new URLSearchParams({
		text: "halcyon",
		title: "季節の言葉",
		url: "https://example.com/words",
		context: "Those halcyon days.",
	});
	await page.goto(`/capture?${query}`);

	await expect(page.getByLabel("集める言葉", { exact: true })).toHaveValue("halcyon");
	await expect(page.getByText("「Those halcyon days.」")).toBeVisible();
	await expect(page.getByText("https://example.com/words")).toBeVisible();
});
