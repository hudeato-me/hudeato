import { test as base, expect, type Page } from "@playwright/test";

// 画面の文言や構造は変わりやすいので、ラベルと HTML の標準的な属性で要素を選ぶ。

export const test = base.extend({
	context: async ({ context }, use) => {
		// 外部のフォントなどに結果が左右されないよう、手元以外への通信は止める
		await context.route(
			(url) => !["localhost", "127.0.0.1"].includes(url.hostname),
			(route) => route.abort(),
		);
		await use(context);
	},
});

export { expect };

export const emailInput = (page: Page) =>
	page.getByLabel(/メールアドレス/).and(page.locator("input"));

export const passwordInput = (page: Page) =>
	page.getByLabel(/パスワード/).and(page.locator("input")).first();

// サーバー描画された画面は、React が動き出す前に操作すると素の HTML として送信される。
export const waitForForm = async (page: Page) => {
	await page.waitForFunction(() => {
		const form = document.querySelector("form");
		return (
			form != null &&
			Object.keys(form).some((key) => key.startsWith("__reactProps"))
		);
	});
};
