import type { BrowserContext, Page } from "@playwright/test";
import { API_URL, WEB_URL } from "../env";
import { expect, test } from "./helpers";

// 一覧・ホーム・眺める。ほかのテストの言葉を壊さないよう、毎回新しい人と言葉を用意する

const WORDS = [
	["木漏れ日", "木の葉の間からさす日の光"],
	["serene", "澄みきって静かな"],
	["花筏", "水面に連なる花びら"],
	["luminous", "光を放つような"],
	["朝凪", "朝の、風がやむひととき"],
	["solace", "慰め、安らぎ"],
] as const;

// 新しいものが先頭に並ぶので、最後に作った言葉が1番目になる
const NEWEST = "solace";

const prepare = async (context: BrowserContext, page: Page) => {
	const headers = { origin: WEB_URL };
	const signUp = await context.request.post(`${API_URL}/api/auth/sign-up/email`, {
		headers,
		data: {
			email: `browse-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`,
			password: "password1234",
			name: "browse",
		},
	});
	expect(signUp.ok()).toBe(true);
	// 初回の案内は別のテストで確かめる
	const onboarded = await context.request.post(`${API_URL}/api/v1/onboarding/complete`, { headers });
	expect(onboarded.ok()).toBe(true);
	const created = await context.request.post(`${API_URL}/api/v1/sets`, {
		headers,
		data: { name: "季節の言葉" },
	});
	expect(created.ok()).toBe(true);
	const sets = await (await context.request.get(`${API_URL}/api/v1/sets`, { headers })).json();
	const list = Array.isArray(sets) ? sets : (sets.data ?? sets.items ?? sets.wordSets);
	const setId: string = list[0].id;
	for (const [text, meaning] of WORDS) {
		const response = await context.request.post(`${API_URL}/api/v1/sets/${setId}/words`, {
			headers,
			data: { text, meanings: [{ meaning, slot: 1 }] },
		});
		expect(response.ok()).toBe(true);
	}
	return { setId, page };
};

const row = (page: Page, text: string) =>
	page.locator("li").filter({ has: page.locator("[data-word-row]", { hasText: text }) });

// 端末（IndexedDB）に残してある、画面のデータ
const readPersistedCache = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<string>((resolve) => {
				const open = indexedDB.open("keyval-store");
				open.onsuccess = () => {
					const request = open.result
						.transaction("keyval")
						.objectStore("keyval")
						.get("REACT_QUERY_OFFLINE_CACHE");
					request.onsuccess = () => resolve(JSON.stringify(request.result ?? null));
					request.onerror = () => resolve("");
				};
				open.onerror = () => resolve("");
			}),
	);

// 覚えた言葉の行には、印と読み上げ用の「覚えた」がつく
const mark = (page: Page, text: string) =>
	row(page, text).locator("span.sr-only", { hasText: "覚えた" });

test("一覧はキーボードで開き、絞り込み、まとめて覚えたにできる", async ({ page, context, isMobile }) => {
	test.skip(isMobile, "キーボードの操作はデスクトップの流れ");
	await prepare(context, page);
	await page.goto("/list");
	await expect(row(page, NEWEST)).toBeVisible();

	await page.keyboard.press("j");
	await page.keyboard.press("j");
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/list\?.*word=/);
	const panel = page.getByRole("complementary", { name: "言葉の詳細" });
	await expect(panel.getByText("朝の、風がやむひととき")).toBeVisible();

	await page.keyboard.press("Escape");
	await expect(page).not.toHaveURL(/word=/);

	await page.keyboard.press("/");
	await page.keyboard.type("花びら");
	await expect(page.locator("[data-word-row]")).toHaveCount(1);
	await expect(row(page, "花筏")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.locator("[data-word-row]")).toHaveCount(WORDS.length);

	await page.keyboard.press("Escape");
	await row(page, "serene").getByRole("checkbox").click();
	await row(page, "花筏").getByRole("checkbox").click();
	await page.keyboard.press("m");
	await expect(page.getByText("2語を覚えました").first()).toBeVisible();
	await expect(mark(page, "serene")).toHaveCount(1);
	await expect(mark(page, "花筏")).toHaveCount(1);
});

test("選んでまとめて削除しても、取り消せば戻る", async ({ page, context }) => {
	await prepare(context, page);
	await page.goto("/list");
	await expect(row(page, NEWEST)).toBeVisible();

	await page.getByRole("button", { name: "選択", exact: true }).click();
	await page.locator("[data-word-row]", { hasText: "serene" }).click();
	await page.locator("[data-word-row]", { hasText: "朝凪" }).click();
	await page.getByRole("toolbar").getByRole("button", { name: "削除" }).click();
	await expect(page.locator("[data-word-row]")).toHaveCount(WORDS.length - 2);

	await page.getByRole("button", { name: "取り消す" }).click();
	await expect(page.locator("[data-word-row]")).toHaveCount(WORDS.length);
});

test("スマホは行を左へ払うと削除、右へ払うと覚えたになる", async ({ page, context, isMobile }) => {
	test.skip(!isMobile, "指の操作はスマホの流れ");
	await prepare(context, page);
	await page.goto("/list");
	await expect(row(page, NEWEST)).toBeVisible();

	const cdp = await context.newCDPSession(page);
	const swipe = async (text: string, fromX: number, toX: number) => {
		const box = (await row(page, text).boundingBox())!;
		const y = box.y + box.height / 2;
		const send = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
			cdp.send("Input.dispatchTouchEvent", {
				type,
				touchPoints: x === undefined ? [] : [{ x, y }],
			});
		await send("touchStart", fromX);
		for (let step = 1; step <= 8; step++) {
			await send("touchMove", fromX + ((toX - fromX) * step) / 8);
			await page.waitForTimeout(30);
		}
		await send("touchEnd");
	};

	await swipe("serene", 60, 240);
	await expect(mark(page, "serene")).toHaveCount(1);

	await swipe("朝凪", 340, 30);
	await expect(page.locator("[data-word-row]", { hasText: "朝凪" })).toHaveCount(0);
	await page.getByRole("status").filter({ hasText: "朝凪" }).first().waitFor();
	await page
		.getByRole("button", { name: "取り消す" })
		.and(page.locator(":visible"))
		.last()
		.click();
	await expect(page.locator("[data-word-row]", { hasText: "朝凪" })).toHaveCount(1);
});

test("無い言葉へのリンクは、一覧を出して知らせる", async ({ page, context }) => {
	const { setId } = await prepare(context, page);
	await page.goto(`/list?set=${setId}&word=00000000-0000-0000-0000-000000000000`);
	await expect(page.getByText(/この言葉は見つかりませんでした/).first()).toBeVisible();
	await expect(page).not.toHaveURL(/word=/);
	await expect(row(page, NEWEST)).toBeVisible();
});

// 拡張機能など、この画面の外で集めたあとに開くリンク。端末に残した一覧はまだ古い
test("外で集めた言葉へのリンクは、直前に一覧を見ていても、一覧と詳細の両方に出る", async ({
	page,
	context,
	isMobile,
}) => {
	const { setId } = await prepare(context, page);
	await page.goto("/list");
	await expect(row(page, NEWEST)).toBeVisible();
	// 一覧が端末に保存されるのは少し後。保存される前では、古い一覧にならない
	await expect.poll(() => readPersistedCache(page)).toContain(NEWEST);
	const headers = { origin: WEB_URL };
	// 画面を待つ間に手元のサーバーが閉じた接続を使い回すことがあるので、その時だけ送り直す
	const maxRetries = 2;

	// 選んでいるセットとは別の、いま作ったばかりのセットに入れる
	const created = await context.request.post(`${API_URL}/api/v1/sets`, {
		headers,
		maxRetries,
		data: { name: "旅の言葉" },
	});
	expect(created.ok()).toBe(true);
	const sets = await (await context.request.get(`${API_URL}/api/v1/sets`, { headers, maxRetries })).json();
	const otherId: string = sets.find((set: { id: string }) => set.id !== setId).id;

	for (const [targetSet, text] of [
		[setId, "潮騒"],
		[otherId, "旅愁"],
	]) {
		const response = await context.request.post(`${API_URL}/api/v1/sets/${targetSet}/words`, {
			headers,
			maxRetries,
			data: { text, meanings: [{ meaning: `${text}の意味`, slot: 1 }] },
		});
		expect(response.ok()).toBe(true);
		const list = await (
			await context.request.get(`${API_URL}/api/v1/sets/${targetSet}/words`, { headers, maxRetries })
		).json();
		const wordId: string = list.items.find((word: { text: string }) => word.text === text).id;

		await page.goto(`/list?set=${targetSet}&word=${wordId}`);
		await expect(page.getByText(`${text}の意味`).filter({ visible: true }).first()).toBeVisible();
		if (!isMobile) await expect(row(page, text)).toBeVisible();
		await expect(page).toHaveURL(new RegExp(`word=${wordId}`));
	}
});

test("ホームの紙に言葉が置かれ、選ぶと詳しく見られる", async ({ page, context }) => {
	await prepare(context, page);
	await page.goto("/dashboard");

	const today = page.getByRole("region", { name: "今日やること" });
	// 集めたばかりの言葉は、はじめて解く言葉として出る
	await expect(today.getByText(`${WORDS.length}語あります`)).toBeVisible();
	await expect(today.getByRole("link", { name: "単語帳でめくる" })).toBeVisible();

	const paper = page.getByRole("group", { name: "集めた言葉" });
	await expect(paper.getByRole("button")).toHaveCount(WORDS.length);
	await paper.getByRole("button", { name: "花筏" }).click();
	await expect(page.getByRole("dialog").getByText("水面に連なる花びら")).toBeVisible();
});

test("眺めるは本のようにめくれて、覚えたにできる", async ({ page, context, isMobile }) => {
	await prepare(context, page);
	await page.goto("/browse");
	const slider = page.getByRole("slider", { name: "ページを選ぶ" });
	await expect(slider).toHaveValue("1");
	const book = page.getByRole("region", { name: "集めた言葉の本" });
	await expect(book.getByText("慰め、安らぎ").first()).toBeVisible();

	if (isMobile) await page.getByRole("button", { name: "次のページ" }).click();
	else await page.keyboard.press("ArrowRight");
	await expect(slider).toHaveValue("2");

	// めくり終わって、開いているページだけが操作できる
	const current = book.locator("button[aria-pressed]:not([inert] button)");
	await expect(current).toHaveCount(1);
	await current.click();
	await expect(current).toHaveAttribute("aria-pressed", "true");

	// 別の画面から戻ると、続きから開く
	await page.goto("/list");
	await page.goto("/browse");
	await expect(slider).toHaveValue("2");
});
