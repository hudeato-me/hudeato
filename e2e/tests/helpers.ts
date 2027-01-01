import {
	test as base,
	expect,
	type APIRequestContext,
	type Page,
} from "@playwright/test";
import { API_URL, WEB_URL } from "../env";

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

export const PASSWORD = "password1234";

export const newEmail = (label: string) =>
	`e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

// 新しいものが先頭に並ぶので、最初に開くセットは "英単語"、いちばん新しい言葉は "resilient"
export const SAMPLE_SETS = [
	{
		name: "日本語",
		words: [
			["夕凪", "夕方の無風の状態"],
			["余白", "何も書かれていない白い部分"],
		],
	},
	{
		name: "英単語",
		words: [
			["ephemeral", "つかの間の、はかない"],
			["candid", "率直な、飾らない"],
			["ambiguous", "あいまいな"],
			["diligent", "勤勉な"],
			["vivid", "鮮やかな"],
			["mellow", "まろやかな"],
			["serene", "澄みきって静かな"],
			["resilient", "立ち直りが早い"],
		],
	},
] as const;

/**
 * テストごとに別の利用者と言葉を用意する。同じ人を並列で使い回すと、互いの言葉が混ざるうえ、
 * 1人あたりのレート制限に当たって落ちる。
 * `context.request` を渡すとそのままログインした状態になり、`request` を渡すとならない。
 */
export const createUser = async (
	request: APIRequestContext,
	{ label = "user", onboarded = true, sets = SAMPLE_SETS }: {
		label?: string;
		onboarded?: boolean;
		sets?: readonly { name: string; words: readonly (readonly [string, string])[] }[];
	} = {},
) => {
	const email = newEmail(label);
	const headers = { origin: WEB_URL };
	const post = async (path: string, data?: unknown) => {
		// 手元のサーバーが閉じた接続を使い回すと切断されるので、その時だけ送り直す
		const response = await request.post(`${API_URL}${path}`, { headers, data, maxRetries: 2 });
		expect(response.ok(), `POST ${path}: ${response.status()}`).toBe(true);
		return response.json();
	};
	await post("/api/auth/sign-up/email", { email, password: PASSWORD, name: "テスト" });
	if (!onboarded) return { email, setIds: [] as string[] };
	await post("/api/v1/onboarding/complete");
	const setIds: string[] = [];
	for (const { name, words } of sets) {
		const setId: string = (await post("/api/v1/sets", { name })).data.id;
		setIds.push(setId);
		for (const [text, meaning] of words) {
			await post(`/api/v1/sets/${setId}/words`, { text, meanings: [{ slot: 1, meaning }] });
		}
	}
	return { email, setIds };
};

// ログイン画面が出ている状態から、フォームで入る
export const signInOnForm = async (page: Page, email: string) => {
	await waitForForm(page);
	await emailInput(page).fill(email);
	await passwordInput(page).fill(PASSWORD);
	await passwordInput(page).press("Enter");
};
