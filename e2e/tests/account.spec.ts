import type { BrowserContext, Page } from "@playwright/test";
import { API_URL, WEB_URL } from "../env";
import {
	emailInput,
	expect,
	passwordInput,
	test,
	waitForForm,
} from "./helpers";

const PASSWORD = "password1234";

// 登録やログインの回数制限が、テスト同士で重ならないようにする
const randomIp = () =>
	`10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250)).join(".")}`;

test.beforeEach(async ({ context }) => {
	await context.setExtraHTTPHeaders({ "cf-connecting-ip": randomIp() });
});

const newEmail = (label: string) =>
	`e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

// 画面を通さずに登録して、ログインした状態にする
const createAccount = async (
	context: BrowserContext,
	{ onboarded = true }: { onboarded?: boolean } = {},
) => {
	const email = newEmail("account");
	const headers = { origin: WEB_URL, "cf-connecting-ip": randomIp() };
	const signUp = await context.request.post(`${API_URL}/api/auth/sign-up/email`, {
		data: { email, password: PASSWORD, name: "テスト" },
		headers,
	});
	expect(signUp.ok()).toBe(true);
	if (onboarded) {
		const done = await context.request.post(
			`${API_URL}/api/v1/onboarding/complete`,
			{ headers },
		);
		expect(done.ok()).toBe(true);
	}
	return email;
};

const signIn = async (page: Page, email: string, password: string) => {
	await emailInput(page).fill(email);
	await passwordInput(page).fill(password);
	await passwordInput(page).press("Enter");
};

test("ログインの間違いはその場で分かり、元のページへ戻る", async ({
	page,
	context,
}) => {
	const email = await createAccount(context);
	await context.clearCookies();

	await page.goto("/settings?section=account");
	await page.waitForURL(/\/login\?redirect=/);
	await waitForForm(page);

	await signIn(page, email, "wrong-password");
	await expect(page.getByRole("alert")).toHaveText(
		"メールアドレスかパスワードが違います",
	);
	await expect(emailInput(page)).toHaveValue(email);

	await passwordInput(page).fill(PASSWORD);
	await passwordInput(page).press("Enter");
	await expect(page).toHaveURL(/\/settings\?section=account/);
	await expect(page.getByLabel("名前")).toHaveValue("テスト");

	// ログイン済みならログイン画面を挟まない
	await page.goto("/login");
	await expect(page).toHaveURL(/\/dashboard/);
});

test("登録との切り替えで入力を失わず、再設定を依頼できる", async ({ page }) => {
	await page.goto("/login");
	await waitForForm(page);
	await emailInput(page).fill("nobody@example.com");
	await passwordInput(page).fill("typed-password");

	await page.getByRole("button", { name: "アカウントを作る" }).click();
	await expect(emailInput(page)).toHaveValue("nobody@example.com");
	await expect(passwordInput(page)).toHaveValue("typed-password");
	await expect(passwordInput(page)).toHaveAttribute(
		"autocomplete",
		"new-password",
	);
	await page.getByRole("button", { name: "ログインする" }).click();

	await page.getByRole("button", { name: "パスワードを忘れた" }).click();
	await page.getByRole("button", { name: "再設定のメールを送る" }).click();
	// 登録の無いアドレスでも、同じ案内になる
	await expect(
		page.getByRole("heading", { name: "メールを確かめてください" }),
	).toBeVisible();
});

test("案内で見本を裏返し、最初の言葉を集める", async ({ page, context }) => {
	await createAccount(context, { onboarded: false });

	await page.goto("/dashboard");
	await expect(page).toHaveURL(/\/onboarding/);

	// キーボードだけで進める
	await page.getByRole("button", { name: /^日本語/ }).press("Enter");
	const card = page.locator("[data-flip-card]");
	await expect(card).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(card).toHaveAttribute("aria-pressed", "true");

	await page.getByRole("button", { name: "自分の言葉を集める" }).click();
	await page.getByRole("textbox", { name: "最初の言葉" }).fill("薫風");
	await page.keyboard.press("Enter");
	await page.getByRole("button", { name: "ホームへ" }).click();

	await expect(page).toHaveURL(/\/dashboard/);
	await expect(
		page.getByText("薫風").filter({ visible: true }).first(),
	).toBeVisible();

	// 済ませた案内には戻らない
	await page.goto("/onboarding");
	await expect(page).toHaveURL(/\/dashboard/);
});

test("案内をあとにすると、見本の形でセットができる", async ({
	page,
	context,
}) => {
	await createAccount(context, { onboarded: false });
	await page.goto("/onboarding");
	await page.getByRole("button", { name: "あとで" }).click();

	await expect(page).toHaveURL(/\/dashboard/);
	await expect(
		page.getByRole("heading", { name: "最初の言葉を集めましょう" }),
	).toBeVisible();
	await page.reload();
	await expect(page).toHaveURL(/\/dashboard/);
});

test("パスキーを登録して、パスキーでログインする", async ({
	page,
	context,
}) => {
	const cdp = await context.newCDPSession(page);
	await cdp.send("WebAuthn.enable");
	await cdp.send("WebAuthn.addVirtualAuthenticator", {
		options: {
			protocol: "ctap2",
			transport: "internal",
			hasResidentKey: true,
			hasUserVerification: true,
			isUserVerified: true,
			automaticPresenceSimulation: true,
		},
	});
	await createAccount(context);

	await page.goto("/settings?section=account");
	await page.getByRole("button", { name: "パスキーを追加" }).click();
	await expect(page.getByRole("button", { name: /を削除$/ })).toBeVisible();

	await context.clearCookies();
	await page.goto("/login?redirect=%2Flist");
	// 入力欄の候補（自動入力）から先に通ることもある
	await page
		.getByRole("button", { name: "パスキー", exact: true })
		.click({ timeout: 5_000 })
		.catch(() => {});
	await expect(page).toHaveURL(/\/list/);
});

test("名前を変え、課金が無ければプランの項目を出さない", async ({
	page,
	context,
}, testInfo) => {
	await createAccount(context);
	await page.goto("/settings?section=account");

	await page.getByLabel("名前").fill("新しい名前");
	await page.getByRole("button", { name: "保存" }).click();
	await expect(page.getByText("名前を保存しました")).toBeAttached();
	await page.reload();
	await expect(page.getByLabel("名前")).toHaveValue("新しい名前");

	// 開発用の API は課金が未設定
	if (testInfo.project.name === "mobile") {
		await page.getByRole("button", { name: "設定", exact: true }).click();
	}
	const nav = page.getByRole("navigation", { name: "設定の項目" });
	await expect(nav.getByRole("link", { name: "音と触覚" })).toBeVisible();
	await expect(nav.getByRole("link", { name: /プラン/ })).toHaveCount(0);
});

test("アカウントを削除すると、同じメールではログインできない", async ({
	page,
	context,
}) => {
	const email = await createAccount(context);
	await page.goto("/settings?section=account");

	await page.getByRole("button", { name: "削除へ" }).click();
	const dialog = page.getByRole("dialog");
	const confirm = dialog.getByRole("button", { name: "完全に削除する" });
	await expect(confirm).toBeDisabled();
	await dialog.getByLabel(/パスワードを入力/).fill(PASSWORD);
	await confirm.click();

	await expect(page).toHaveURL(/\/login\?notice=account-deleted/);
	await expect(page.getByRole("status").filter({ hasText: "削除しました" })).toBeVisible();

	await waitForForm(page);
	await signIn(page, email, PASSWORD);
	await expect(page.getByRole("alert")).toHaveText(
		"メールアドレスかパスワードが違います",
	);
});
