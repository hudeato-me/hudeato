import type { Page } from "@playwright/test";
import { createUser, expect, signInOnForm, test } from "./helpers";

// 集める流れの確認

// 未ログインで開いた先から、ログインして戻る
const signIn = async (page: Page, email: string, path: string) => {
	await page.goto(path);
	await page.waitForURL(/\/login/);
	await signInOnForm(page, email);
};

const waitForPersisted = (page: Page, text: string) =>
	expect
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
		.toContain(text);

const wordInput = (page: Page) =>
	page.getByRole("textbox", { name: "言葉", exact: true });
const collected = (page: Page) => page.getByRole("region", { name: "集めた言葉" });
const panel = (page: Page) => page.locator("[data-word-panel]");

test("持ち込んだ言葉を集め、続けて打って、開いた所でそのまま直せる", async ({
	page,
	request,
}, testInfo) => {
	const { email } = await createUser(request);
	const suffix = `${testInfo.project.name}${Date.now()}`;
	const first = `木漏れ日${suffix}`;
	const second = `薫風${suffix}`;

	// 共有や拡張機能からの入口。未ログインでも、ログインのあとに内容を持って戻る
	const params = new URLSearchParams({
		text: first,
		title: "初夏の随筆",
		url: "https://example.com/essay",
	});
	await signIn(page, email, `/capture?${params}`);
	await expect(wordInput(page)).toHaveValue(first);
	await expect(page.getByRole("button", { name: /初夏の随筆/ })).toBeVisible();

	// 集める先は、この面の中で切り替えられる
	await page.locator("[data-capture]").getByRole("button", { name: "英単語" }).click();
	await page.getByRole("menuitem", { name: "日本語" }).click();
	await expect(wordInput(page)).toBeFocused();

	// Enter だけで集め終わり、そのまま次を打てる
	await wordInput(page).press("Enter");
	await expect(wordInput(page)).toHaveValue("");
	await expect(wordInput(page)).toBeFocused();
	await wordInput(page).fill(second);
	await wordInput(page).press("Enter");
	await expect(collected(page).getByText(second, { exact: true })).toBeVisible();
	// 同じ文は読み上げ用の控えにも入るので、紙に書かれた方を見る
	await expect(collected(page).locator("[data-ink]", { hasText: `「${first}」` })).toBeVisible();

	// 同じ言葉は二重に集めず、開ける
	await wordInput(page).fill(first);
	await expect(page.getByText("すでに集めています").first()).toBeVisible();
	await wordInput(page).press("Enter");

	// 意味は触った所で直せて、読み込み直しても残る
	const meaning = `雨上がりの光 ${suffix}`;
	await panel(page).getByRole("button", { name: "意味を直す" }).click({ force: true });
	const editor = panel(page).getByRole("textbox", { name: "意味" });
	await editor.fill(meaning);
	await editor.press("Enter");
	await expect(panel(page).getByText("保存しました")).toBeVisible();
	// 端末への保存は少し遅れるので、書き込まれてから読み込み直す
	await waitForPersisted(page, meaning);
	await page.reload();
	await expect(panel(page).getByText(meaning)).toBeVisible();
	await expect(panel(page).getByText(/初夏の随筆/)).toBeVisible();
});

test("⌘K から探し、無い言葉はそのまま集め、削除は取り消せる", async ({
	page,
	request,
}, testInfo) => {
	const { email } = await createUser(request);
	const text = `朧月${testInfo.project.name}${Date.now()}`;
	await signIn(page, email, "/list");
	await expect(page).toHaveURL(/\/list/);
	await expect(
		page.getByText("resilient").filter({ visible: true }).first(),
	).toBeVisible();

	const palette = page.getByRole("combobox", { name: "言葉と操作を検索" });
	const openPalette = async () => {
		// ショートカットは画面が描かれた直後に有効になる。負荷が高いと描画だけ先に見えて
		// 最初の一打が届かないことがあるので、開いていなければ打ち直す
		await expect(async () => {
			if (!(await palette.isVisible())) {
				if (testInfo.project.name === "mobile") {
					await page.getByRole("button", { name: "検索", exact: true }).click();
				} else {
					await page.keyboard.press("ControlOrMeta+k");
				}
			}
			await expect(palette).toBeFocused({ timeout: 2_000 });
		}).toPass({ timeout: 15_000 });
	};

	// セットの切り替え
	await openPalette();
	await palette.fill("日本語");
	await expect(page.getByRole("option", { name: "日本語", exact: true })).toBeVisible();
	await palette.press("Enter");
	await expect(palette).toBeHidden();

	const collectOption = (word: string) =>
		page.getByRole("option", { name: `「${word}」を集める` });
	const toast = (message: string) =>
		page.locator("[data-toast]").filter({ hasText: message });

	// 書き足してから集めたいときは、Shift+Enter で入力欄へ
	await openPalette();
	await palette.fill(text);
	await expect(collectOption(text)).toBeVisible();
	await palette.press("Shift+Enter");
	await expect(wordInput(page)).toHaveValue(text);
	await page
		.locator("[data-capture]")
		.getByRole("button", { name: "閉じる", exact: true })
		.click();
	await expect(wordInput(page)).toBeHidden();

	// 無い言葉は、1回で集め終わる。知らせから取り消せる
	const undone = `淡雪${testInfo.project.name}${Date.now()}`;
	await openPalette();
	await palette.fill(undone);
	await expect(collectOption(undone)).toBeVisible();
	await palette.press("Enter");
	await expect(palette).toBeHidden();
	await expect(wordInput(page)).toBeHidden();
	await toast(`「${undone}」を集めました`).getByRole("button", { name: "取り消す" }).click();
	await expect(page.getByText(undone, { exact: true }).filter({ visible: true })).toHaveCount(0);
	await openPalette();
	await palette.fill(undone);
	await expect(collectOption(undone)).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(palette).toBeHidden();

	// 行を選んでも集められる
	await openPalette();
	await palette.fill(text);
	await collectOption(text).click();
	await expect(toast(`「${text}」を集めました`)).toBeVisible();

	// 集めた言葉は検索から開ける
	await openPalette();
	await palette.fill(text);
	await page.getByRole("option", { name: new RegExp(`^${text}`) }).click();
	await expect(panel(page).getByRole("heading", { name: new RegExp(text) })).toBeVisible();

	await panel(page).getByRole("button", { name: "削除" }).click();
	// 2ペインは次の言葉へ移り、シートは閉じる
	await expect(panel(page).getByRole("heading", { name: new RegExp(text) })).toHaveCount(0);
	await toast("削除しました").getByRole("button", { name: "取り消す" }).click();
	await expect(
		page.getByText(text, { exact: true }).filter({ visible: true }).first(),
	).toBeVisible();
});
