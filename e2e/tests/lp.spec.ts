import type { Page } from "@playwright/test";
import { LP_DISPLAY_TEXT } from "../../apps/web/src/lib/fonts";
import { SEED_USER } from "../env";
import { emailInput, expect, passwordInput, test, waitForForm } from "./helpers";

// サーバー描画された画面なので、React が動き出してから操作する
const openTop = async (page: Page) => {
	await page.goto("/");
	await waitForForm(page);
};

const demo = (page: Page) =>
	page.getByRole("form", { name: "ためしに集めてみる" });

test("最初の画面で何のアプリか分かり、見本は AI を呼ばずに試せる", async ({
	page,
}) => {
	const apiWrites: string[] = [];
	page.on("request", (request) => {
		const url = new URL(request.url());
		if (url.pathname.startsWith("/api/") && request.method() !== "GET") {
			apiWrites.push(url.pathname);
		}
	});
	await openTop(page);

	await expect(
		page.getByRole("heading", { level: 1, name: "hudeato.me" }),
	).toBeVisible();
	await expect(page.getByText("言葉集めのアプリです")).toBeInViewport();
	await expect(demo(page)).toBeInViewport();
	await expect(page.getByText("これは見本です。")).toBeVisible();

	await demo(page).getByRole("textbox", { name: "言葉" }).fill("Petrichor");
	await demo(page).getByRole("button", { name: "集める" }).click();
	// 大きさを取るための見えない写しは数えない
	await expect(
		page
			.getByRole("definition")
			.getByText("雨が降ったときに立ちのぼる匂い")
			.filter({ visible: true }),
	).toBeVisible();
	expect(apiWrites).toEqual([]);
});

test("見本に無い言葉は、その言葉を持ったまま登録へ進める", async ({ page }) => {
	await openTop(page);
	await demo(page).getByRole("textbox", { name: "言葉" }).fill("朧月");
	await page.keyboard.press("Enter");

	const link = page.getByRole("link", { name: "登録して、この言葉を集める" });
	await expect(link).toHaveAttribute(
		"href",
		`/login?redirect=${encodeURIComponent(`/capture?text=${encodeURIComponent("朧月")}`)}`,
	);
});

test("空のまま集めようとすると、入力欄で知らせる", async ({ page }) => {
	await openTop(page);
	await demo(page).getByRole("button", { name: "集める" }).click();
	await expect(page.getByRole("alert")).toHaveText("言葉を入力してください");
	await expect(
		demo(page).getByRole("textbox", { name: "言葉" }),
	).toBeFocused();
});

test("キーボードだけで、言葉を選んで集められる", async ({ page }) => {
	await openTop(page);
	const word = page.getByRole("button", { name: "木漏れ日を選ぶ" });
	await word.focus();
	await page.keyboard.press("Enter");
	await expect(
		page.getByRole("button", { name: "「木漏れ日」を集める" }),
	).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(page.getByText("出典：雨上がりの道に木漏れ日が揺れる。")).toBeVisible();
	await expect(word).toBeFocused();
});

test("ログインしていれば、アプリを開ける", async ({ page }) => {
	await page.goto("/login");
	await waitForForm(page);
	await emailInput(page).fill(SEED_USER.email);
	await passwordInput(page).fill(SEED_USER.password);
	await passwordInput(page).press("Enter");
	await page.waitForURL(/dashboard/);

	await page.goto("/");
	await expect(
		page.getByRole("banner").getByRole("link", { name: "アプリを開く" }),
	).toBeVisible();
});

test("丸ゴシックで出す字は、取り寄せる字にすべて含まれている", async ({
	page,
}) => {
	await openTop(page);
	const text = await page.evaluate(() =>
		Array.from(document.querySelectorAll(".font-lp"), (element) =>
			element.textContent ?? "",
		).join(""),
	);
	const missing = [...new Set(text)].filter(
		(char) => /[\u3000-\u9fff\uff00-\uffef]/.test(char) && !LP_DISPLAY_TEXT.includes(char),
	);
	expect(missing).toEqual([]);
});

test("運営者の情報がない間は、規約類のページもリンクも出さない", async ({
	page,
}) => {
	await openTop(page);
	await expect(page.getByRole("navigation", { name: "規約とポリシー" })).toHaveCount(0);
	for (const path of ["/terms", "/privacy", "/legal/commerce"]) {
		await page.goto(path);
		await expect(page.getByText("このページは見つかりません")).toBeVisible();
	}
});

test("検索向けのファイルと共有の画像がそろっている", async ({ request }) => {
	const sitemap = await request.get("/sitemap.xml");
	expect(await sitemap.text()).toContain("<loc>https://hudeato.me/</loc>");
	for (const path of [
		"/robots.txt",
		"/og.png",
		"/favicon.svg",
		"/favicon.ico",
		"/apple-touch-icon.png",
		"/maskable-512x512.png",
	]) {
		expect((await request.get(path)).status(), path).toBe(200);
	}
});
