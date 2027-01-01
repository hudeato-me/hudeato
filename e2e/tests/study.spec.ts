import type { Page } from "@playwright/test";
import { SEED_USER } from "../env";
import {
	emailInput,
	expect,
	passwordInput,
	test,
	waitForForm,
} from "./helpers";

const login = async (page: Page) => {
	// 短い出題にして、時間切れと読み上げが結果に混ざらないようにする
	await page.addInitScript(() => {
		window.localStorage.setItem(
			"hudeato:study-settings",
			JSON.stringify({
				quiz: { scope: "all", direction: "wordToMeaning", count: 5, timeLimit: 30 },
				cards: { scope: "all", direction: "wordToMeaning" },
			}),
		);
		window.localStorage.setItem("hudeato:voice", "false");
		window.localStorage.setItem("flashcard-audio", "false");
	});
	await page.goto("/login");
	await waitForForm(page);
	await emailInput(page).fill(SEED_USER.email);
	await passwordInput(page).fill(SEED_USER.password);
	await passwordInput(page).press("Enter");
	await page.waitForURL(/\/dashboard/);
};

// 出ている紙の選択肢。送り出している前の紙には選択肢が無い
const choice = (page: Page, index: number) =>
	page.locator(`[data-choice="${index}"]`);

const startReview = async (page: Page) => {
	await page.goto("/study");
	// その日のぶんが済んでいるかで、始めるボタンの文言が変わる
	await page
		.getByRole("button", { name: /復習を始める|解きはじめる|先の言葉も解いておく/ })
		.click();
	await expect(page).toHaveURL(/\/quiz/);
	await expect(choice(page, 0)).toBeVisible();
};

test("学習ページから始めて解き切ると、まちがえた問題だけをもう一度解ける", async ({
	page,
}) => {
	await login(page);
	await startReview(page);

	for (let number = 1; number <= 5; number++) {
		await expect(page.getByText(`${number} / 5`)).toBeVisible();
		// 1問目は「わからない」にして、解き直す問題を必ず作る
		await page.keyboard.press(number === 1 ? "0" : "1");
		await page
			.getByRole("button", { name: number === 5 ? /結果を見る/ : /次の問題へ/ })
			.click();
	}

	await expect(page.getByText(/\/ 5問 正解/)).toBeVisible();
	await page.getByRole("button", { name: /まちがえた\d問をもう一度/ }).click();
	await expect(choice(page, 0)).toBeVisible();
	await expect(page.getByText(/^1 \/ [1-5]$/)).toBeVisible();
});

test("指を置いたままずらして離すと、その選択肢に決まる", async ({ browser }, testInfo) => {
	const context = await browser.newContext({
		...testInfo.project.use,
		hasTouch: true,
	});
	const page = await context.newPage();
	await login(page);
	await startReview(page);

	const from = await choice(page, 0).boundingBox();
	const to = await choice(page, 2).boundingBox();
	if (!from || !to) throw new Error("選択肢の位置が取れません");
	const cdp = await context.newCDPSession(page);
	const touch = (type: "touchStart" | "touchMove" | "touchEnd", box?: typeof from) =>
		cdp.send("Input.dispatchTouchEvent", {
			type,
			touchPoints: box ? [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] : [],
		});
	await touch("touchStart", from);
	await touch("touchMove", to);
	await touch("touchEnd");

	// 正解なら correct、違えば wrong。指を置いた1つ目ではなく、離した3つ目に決まる
	await expect(choice(page, 2)).toHaveAttribute("data-state", /correct|wrong/);
	await expect(choice(page, 0)).not.toHaveAttribute("data-state", "wrong");
	await context.close();
});

test("単語帳でめくった1枚を、戻してやり直せる", async ({ page }, testInfo) => {
	await login(page);
	await page.goto("/cards");
	const topCard = page.locator('[data-card="top"]');
	await expect(topCard).toBeVisible();
	await expect(page.getByText(/^1 \/ \d+$/)).toBeVisible();
	const firstText = await topCard.innerText();

	const isTouch = testInfo.project.name === "mobile";
	if (isTouch) await page.getByRole("button", { name: /^覚えた/ }).click();
	else await page.keyboard.press("ArrowRight");
	await expect(page.getByText(/^2 \/ \d+$/)).toBeVisible();
	await expect(page.getByRole("button", { name: /^覚えた/ })).toContainText("1");

	if (isTouch) await page.getByRole("button", { name: "直前の1枚を戻す" }).click();
	else await page.keyboard.press("z");
	await expect(page.getByText(/^1 \/ \d+$/)).toBeVisible();
	await expect(page.getByRole("button", { name: /^覚えた/ })).toContainText("0");
	await expect(topCard).toHaveText(firstText, { useInnerText: true });
});
