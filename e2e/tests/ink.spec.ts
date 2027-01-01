import type { Page } from "@playwright/test";
import { SEED_USER } from "../env";
import {
	emailInput,
	expect,
	passwordInput,
	test,
	waitForForm,
} from "./helpers";

// AI が書いている表示と書き終えた表示は、同じ字のまま移る。
// 一度濃くした字が、薄くなったり消えたりしないことを、字ごとの状態を毎フレーム読んで確かめる

/** 流し直すときの、1回分どうしの間隔 */
const CHUNK_INTERVAL_MS = 100;

interface InkRecord {
	isDone: boolean;
	/** 書きかけ（薄い・まだ書いていない）の字を見た回数 */
	unfinished: number;
	violations: string[];
	/** 止めてある続きを流す */
	release: () => void;
}

declare global {
	interface Window {
		__ink: InkRecord;
	}
}

// AI の返事を受け取りきってから流し直す。半分まで流して止め、詳細を開いてから続きを流すので、
// 端末の速さに左右されない。流し終えるまで、詳細は書き途中として返す
const slowDownCompletion = (page: Page) =>
	page.addInitScript((interval) => {
		let release = () => {};
		const released = new Promise<void>((resolve) => (release = resolve));
		const record: InkRecord = { isDone: true, unfinished: 0, violations: [], release };
		window.__ink = record;
		const original = window.fetch.bind(window);
		window.fetch = async (input, init) => {
			const request = new Request(input, init);
			if (request.headers.get("accept")?.includes("text/event-stream")) {
				record.isDone = false;
				const response = await original(input, init);
				const chunks = (await response.text()).split("\n\n").filter(Boolean);
				const encoder = new TextEncoder();
				const body = new ReadableStream({
					async start(controller) {
						for (const [index, chunk] of chunks.entries()) {
							if (index === Math.ceil(chunks.length / 2)) await released;
							await new Promise((resolve) => setTimeout(resolve, interval));
							if (chunk.includes('"type":"done"')) record.isDone = true;
							controller.enqueue(encoder.encode(`${chunk}\n\n`));
						}
						controller.close();
					},
				});
				return new Response(body, response);
			}
			const response = await original(input, init);
			const isDetail = request.method === "GET" && /\/words\/[0-9a-f-]{36}(\?|$)/.test(request.url);
			if (!isDetail || record.isDone) return response;
			const json = await response.json();
			if (json.data) Object.assign(json.data, { meanings: [], completionStatus: "pending" });
			return Response.json(json, { status: response.status });
		};
	}, CHUNK_INTERVAL_MS);

// 詳細の欄ごとに、濃くなった字を覚えて見張る
const watchInk = (page: Page) =>
	page.evaluate(() => {
		const dark = new Map<string, string>();
		const fieldOf = (element: Element) =>
			element.closest("dd")?.previousElementSibling?.textContent ??
			(element.closest(".border-l-2") ? "例文" : "意味");
		const covers = (ranges: AbstractRange[], node: Node, index: number) =>
			ranges.some((r) => r.startContainer === node && index >= r.startOffset && index < r.endOffset);
		const sample = () => {
			// 型の定義に読み取りの操作が無いので、Map として読む
			const highlights = CSS.highlights as unknown as Map<string, Set<AbstractRange>>;
			const unwritten = Array.from(highlights.get("ink-unwritten") ?? []);
			const wet = Array.from(highlights.get("ink-wet") ?? []);
			const seen = new Set<string>();
			for (const span of Array.from(document.querySelectorAll("[data-word-panel] [data-ink]"))) {
				const node = span.firstChild;
				if (!node) continue;
				const field = fieldOf(span);
				const text = node.textContent ?? "";
				seen.add(field);
				let next = "";
				for (let i = 0; i < text.length; i++) {
					const isDark = !covers(unwritten, node, i) && !covers(wet, node, i);
					if (!isDark) window.__ink.unfinished++;
					next += isDark ? text[i] : "\0";
				}
				const before = dark.get(field) ?? "";
				for (let i = 0; i < before.length; i++) {
					if (before[i] !== "\0" && next[i] !== before[i]) {
						window.__ink.violations.push(`${field} ${i}文字目「${before[i]}」`);
						break;
					}
				}
				dark.set(field, next);
			}
			for (const [field, value] of dark) {
				if (!seen.has(field) && value.replaceAll("\0", "")) {
					window.__ink.violations.push(`${field} が消えた`);
					dark.delete(field);
				}
			}
			requestAnimationFrame(sample);
		};
		requestAnimationFrame(sample);
	});

test("AI が書き終えても、濃くなった字は薄く戻らない", async ({ page }, testInfo) => {
	// ほかのテストが見る「英単語」を増やさないよう、「日本語」セットへ集める
	const word = `字送り${testInfo.project.name}${Date.now()}`;
	await slowDownCompletion(page);
	await page.goto(`/capture?${new URLSearchParams({ text: word })}`);
	await page.waitForURL(/\/login/);
	await waitForForm(page);
	await emailInput(page).fill(SEED_USER.email);
	await passwordInput(page).fill(SEED_USER.password);
	await passwordInput(page).press("Enter");

	const input = page.getByRole("textbox", { name: "言葉", exact: true });
	await expect(input).toHaveValue(word);
	await page.locator("[data-capture]").getByRole("button", { name: "英単語" }).click();
	await page.getByRole("menuitem", { name: "日本語" }).click();
	await input.press("Enter");

	// 書いている途中で、詳細を開く
	await page.locator("[data-capture]").getByRole("region", { name: "集めた言葉" }).getByRole("button").first().click();
	const panel = page.locator("[data-word-panel]");
	await expect(panel.getByRole("heading", { name: word })).toBeVisible();
	await watchInk(page);
	await expect(panel.getByText("AI が書いています")).toBeVisible();
	await page.evaluate(() => window.__ink.release());

	await expect.poll(() => page.evaluate(() => window.__ink.isDone), { timeout: 30_000 }).toBe(true);
	await expect(panel.getByRole("button", { name: "AI に頼む" })).toBeVisible();
	// 書き終わったあとに取り直した詳細へ差し替わる分も見る
	await page.waitForTimeout(1500);

	const record = await page.evaluate(() => window.__ink);
	expect(record.unfinished, "書いている途中を見られている").toBeGreaterThan(0);
	expect(record.violations).toEqual([]);
});
