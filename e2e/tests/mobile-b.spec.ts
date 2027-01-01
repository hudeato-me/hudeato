// アプリの学習（クイズ・単語帳・眺める）と設定。playwright.app.config.ts で動かす。
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";

const PASSWORD = "password1234";
const WORDS = [
	["ephemeral", "つかの間の、はかない"],
	["resilient", "立ち直りが早い"],
	["candid", "率直な、飾らない"],
	["ambiguous", "あいまいな"],
	["diligent", "勤勉な"],
	["vivid", "鮮やかな"],
	["mellow", "まろやかな"],
	["profound", "奥深い"],
	["subtle", "かすかな"],
] as const;

// テストごとに別の人を用意して、並列に動いても互いの記録が混ざらないようにする
const createAccount = async (request: APIRequestContext) => {
	const api = process.env.E2E_APP_API_URL!;
	const headers = { Origin: process.env.E2E_APP_URL! };
	const email = `app-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
	const signUp = await request.post(`${api}/api/auth/sign-up/email`, {
		data: { email, password: PASSWORD, name: "確認" },
		headers,
	});
	expect(signUp.ok()).toBeTruthy();
	// 初回の案内は別のテストで確かめる
	const onboarded = await request.post(`${api}/api/v1/onboarding/complete`, { headers });
	expect(onboarded.ok()).toBeTruthy();
	const set = await request.post(`${api}/api/v1/sets`, {
		data: { name: "英単語" },
		headers,
	});
	const setId = (await set.json()).data.id as string;
	for (const [text, meaning] of WORDS) {
		const word = await request.post(`${api}/api/v1/sets/${setId}/words`, {
			data: { text, meanings: [{ slot: 1, meaning }] },
			headers,
		});
		expect(word.ok()).toBeTruthy();
	}
	return email;
};

const logIn = async (page: Page, email: string) => {
	await page.goto("/login");
	await page.getByLabel("メールアドレス").fill(email);
	await page.getByLabel("パスワード", { exact: true }).fill(PASSWORD);
	await page.getByLabel("パスワード", { exact: true }).press("Enter");
	await page.waitForURL((url) => !url.pathname.startsWith("/login"));
};

const signedIn = async (page: Page, request: APIRequestContext) => {
	const email = await createAccount(request);
	await logIn(page, email);
	return email;
};

const counter = (page: Page) => page.getByText(/^\d+ \/ \d+$/).first();

test("クイズをキーボードだけで解き、結果が履歴に残る", async ({ page, request }) => {
	await signedIn(page, request);
	await page.goto("/quiz");
	await page.getByRole("radio", { name: "5問" }).click();
	await page.getByRole("button", { name: "始める" }).click();
	// 結果の保存は画面の表示を待たせない。開き直す前に、届いたことを確かめる
	const saved = page.waitForResponse(
		(response) => response.request().method() === "POST" && /\/sessions$/.test(response.url()),
	);

	for (let question = 1; question <= 5; question++) {
		await expect(counter(page)).toHaveText(`${question} / 5`);
		await page.keyboard.press("1");
		// 答えた後は「わからない」の場所が次へ進むボタンになる
		await expect(
			page.getByRole("button", { name: question < 5 ? "次の問題へ" : "結果を見る" }),
		).toBeVisible();
		await page.keyboard.press("Enter");
	}

	await expect(page.getByLabel(/^5問中\d問正解/)).toBeVisible();
	await page.getByRole("button", { name: "次のクイズへ" }).waitFor();
	expect((await saved).ok()).toBe(true);

	await page.goto("/quiz");
	await expect(page.getByLabel(/、5問中\d問正解$/)).toBeVisible();
});

test("単語帳は、はらって仕分け、1枚戻せる", async ({ page, request }) => {
	await signedIn(page, request);
	await page.goto("/cards");
	const card = page.getByRole("button", { name: /^表、/ }).first();
	await expect(counter(page)).toHaveText("1 / 9");
	const firstWord = await card.getAttribute("aria-label");

	// 少しだけ引いて離すと、戻ってくる
	const box = (await card.boundingBox())!;
	const from = { x: box.x + box.width / 2, y: box.y + box.height / 3 };
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	// ゆっくり引く。続けて送ると1コマごとの間隔しだいで「はらった」速さを超え、仕分けになる
	for (let step = 1; step <= 5; step++) {
		await page.mouse.move(from.x + step * 8, from.y);
		await page.waitForTimeout(50);
	}
	await page.mouse.up();
	await expect(counter(page)).toHaveText("1 / 9");

	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x + 220, from.y, { steps: 10 });
	await page.mouse.up();
	await expect(counter(page)).toHaveText("2 / 9");
	await expect(page.getByRole("button", { name: /^覚えた。いま1枚/ })).toBeVisible();

	await page.getByRole("button", { name: "1枚戻す" }).click();
	await expect(counter(page)).toHaveText("1 / 9");
	await expect(card).toHaveAttribute("aria-label", firstWord!);

	// 裏返して、キーボードで最後まで
	await page.keyboard.press(" ");
	await expect(page.getByRole("button", { name: /^裏、/ }).first()).toBeVisible();
	for (let index = 0; index < 9; index++) await page.keyboard.press("ArrowRight");
	await expect(page.getByLabel("覚えた 9、まだ 0")).toBeVisible();
});

test("通信が切れている間の仕分けは、つながると1回ずつ届く", async ({
	page,
	request,
	context,
}) => {
	await signedIn(page, request);
	await page.goto("/cards");
	await expect(counter(page)).toHaveText("1 / 9");

	const statuses: number[] = [];
	const reviewIds: string[] = [];
	page.on("response", (response) => {
		if (response.request().method() !== "POST" || !/\/swipe$/.test(response.url())) return;
		statuses.push(response.status());
		reviewIds.push(response.request().postDataJSON().clientReviewId);
	});

	await context.setOffline(true);
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("ArrowLeft");
	await expect(counter(page)).toHaveText("3 / 9");
	expect(statuses).toHaveLength(0);

	await context.setOffline(false);
	await expect.poll(() => statuses).toEqual([201, 201]);
	expect(new Set(reviewIds).size).toBe(2);
});

test("眺めるはページをめくり、言葉の中身を開ける", async ({ page, request }) => {
	await signedIn(page, request);
	await page.goto("/browse");
	await expect(counter(page)).toHaveText("1 / 2");
	await page.keyboard.press("ArrowRight");
	await expect(counter(page)).toHaveText("2 / 2");
	await page.getByRole("button", { name: "前のページ" }).click();
	await expect(counter(page)).toHaveText("1 / 2");

	await page.getByRole("button", { name: "candid" }).click();
	await expect(page.getByText("率直な、飾らない")).toBeVisible();
});

test("設定でパスワードを変え、アカウントを削除できる", async ({ page, request }) => {
	const email = await signedIn(page, request);
	await page.goto("/settings");

	await page.getByRole("button", { name: "パスワードを変える" }).click();
	await page.getByLabel("今のパスワード").fill("wrong-password");
	await page.getByLabel("新しいパスワード").fill("password5678");
	await page.getByRole("button", { name: "変更する" }).click();
	await expect(page.getByText("パスワードが違います")).toBeVisible();
	await page.getByLabel("今のパスワード").fill(PASSWORD);
	await page.getByRole("button", { name: "変更する" }).click();
	await expect(page.getByText("パスワードを変えました")).toBeVisible();

	await page.getByRole("button", { name: "アカウントを削除する" }).click();
	await page.getByLabel("確認のためのパスワード").fill("password5678");
	await page.getByRole("button", { name: "アカウントを削除する" }).last().click();
	await page.waitForURL(/\/login/);

	await page.getByLabel("メールアドレス").fill(email);
	await page.getByLabel("パスワード", { exact: true }).fill("password5678");
	await page.getByLabel("パスワード", { exact: true }).press("Enter");
	await expect(page.getByRole("alert")).toBeVisible();
	await expect(page).toHaveURL(/\/login/);
});
