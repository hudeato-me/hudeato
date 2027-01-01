import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "./helpers";

// アプリの集める・眺める・直す流れを確かめる。playwright.app.config.ts で動かす。

const PASSWORD = "password1234";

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
	const response = await request.post(`${process.env.E2E_APP_API_URL}/api/auth/sign-up/email`, {
		headers: { Origin: process.env.E2E_APP_URL! },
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
	// 出典はページ名とドメインだけを見せ、URL の全文は出さない
	await expect(page.getByText("季節の言葉")).toBeVisible();
	await expect(page.getByText("example.com", { exact: true })).toBeVisible();
	await expect(page.getByText("https://example.com/words")).toHaveCount(0);
});
