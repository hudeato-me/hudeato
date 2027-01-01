import type { Page } from "@playwright/test";
import { SEED_USER } from "../env";
import {
	emailInput,
	expect,
	passwordInput,
	test,
	waitForForm,
} from "./helpers";

const SIGN_UP = /サインアップ|新規登録|アカウントを?作|はじめて/;

// ログイン画面から登録し、ダッシュボードまで進む
const signUp = async (page: Page, email: string) => {
	// 登録への切り替えは、タブ・ボタン・リンクのどれでもよい
	const signUpSwitch = page
		.getByRole("tab", { name: SIGN_UP })
		.or(page.getByRole("button", { name: SIGN_UP }))
		.or(page.getByRole("link", { name: SIGN_UP }))
		.first();
	// vite dev は依存の最適化で画面を読み直すことがあるため、切り替わるまで押し直す
	await expect(async () => {
		await signUpSwitch.click();
		await expect(
			page.locator('input[autocomplete="new-password"]'),
		).toBeVisible({ timeout: 2_000 });
	}).toPass();

	await emailInput(page).fill(email);
	await passwordInput(page).fill("password1234");
	await passwordInput(page).press("Enter");

	// 初回の案内がある場合は、あとで済ませる
	await page.waitForURL(/\/(dashboard|onboarding)/);
	const later = /あとで|スキップ/;
	await expect(async () => {
		if (new URL(page.url()).pathname.startsWith("/onboarding")) {
			await page
				.getByRole("button", { name: later })
				.or(page.getByRole("link", { name: later }))
				.first()
				.click({ timeout: 2_000 });
		}
		await expect(page).toHaveURL(/\/dashboard/, { timeout: 2_000 });
	}).toPass();
};

test("サインアップするとダッシュボードに着く", async ({ page }, testInfo) => {
	await page.goto("/login");
	await waitForForm(page);

	await signUp(page, `e2e-${testInfo.project.name}-${Date.now()}@example.com`);

	await expect(
		page.getByText(/言葉/).filter({ visible: true }).first(),
	).toBeVisible();
});

test("ログインすると集めた言葉が一覧に並ぶ", async ({ page }) => {
	// 未ログインで開いた画面には、ログイン後に戻ってくる
	await page.goto("/list");
	await page.waitForURL(/\/login/);
	await waitForForm(page);

	await emailInput(page).fill(SEED_USER.email);
	await passwordInput(page).fill(SEED_USER.password);
	await passwordInput(page).press("Enter");

	await expect(page).toHaveURL(/\/list/);
	// シードでいちばん新しい言葉
	await expect(
		page.getByText("resilient").filter({ visible: true }).first(),
	).toBeVisible();
});

test("セッションが切れた端末で別の人が登録しても、前の人の言葉は見えない", async ({
	page,
	context,
}, testInfo) => {
	await page.goto("/login");
	await waitForForm(page);
	await emailInput(page).fill(SEED_USER.email);
	await passwordInput(page).fill(SEED_USER.password);
	await passwordInput(page).press("Enter");
	const seededWord = page.getByText("resilient").filter({ visible: true });
	await expect(seededWord.first()).toBeVisible();

	// 端末への保存は少し遅れて行われるので、書き込まれるまで待つ
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					new Promise<string>((resolve) => {
						const open = indexedDB.open("keyval-store");
						open.onsuccess = () => {
							const read = open.result
								.transaction("keyval")
								.objectStore("keyval")
								.get("REACT_QUERY_OFFLINE_CACHE");
							read.onsuccess = () => {
								resolve(JSON.stringify(read.result ?? null));
								open.result.close();
							};
						};
					}),
			),
		)
		.toContain("resilient");

	// ログアウトの操作を通らずに切れると、端末のキャッシュは残ったままになる
	await context.clearCookies();
	await page.goto("/login");
	await waitForForm(page);
	await signUp(page, `e2e-other-${testInfo.project.name}-${Date.now()}@example.com`);

	// 案内を後回しにするとセットが1つできるので、新しい人の空のホームが見える
	await expect(
		page.getByRole("heading", { name: "最初の言葉を集めましょう" }),
	).toBeVisible();
	await expect(seededWord).toHaveCount(0);
});
