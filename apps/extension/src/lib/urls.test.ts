import { describe, expect, it } from "vitest";
import { createWebUrls, isSignedInPage } from "./urls";

const origin = "https://hudeato.me";

describe("isSignedInPage", () => {
	it("アプリの中の画面だけをログイン済みとみなす", () => {
		expect(isSignedInPage(origin, `${origin}/dashboard`)).toBe(true);
		expect(isSignedInPage(origin, `${origin}/list?word=1`)).toBe(true);
		expect(isSignedInPage(origin, `${origin}/`)).toBe(false);
		expect(isSignedInPage(origin, `${origin}/login?redirect=/list`)).toBe(false);
		expect(isSignedInPage(origin, `${origin}/onboarding`)).toBe(false);
		expect(isSignedInPage(origin, "https://example.com/dashboard")).toBe(false);
	});
});

describe("createWebUrls", () => {
	it("言葉を開く URL にセットと言葉を付ける", () => {
		expect(createWebUrls(origin).list("s 1", "w1")).toBe(
			`${origin}/list?set=s+1&word=w1`,
		);
	});

	it("プランは設定のプランの項目を直接開く", () => {
		expect(createWebUrls(origin).plans).toBe(`${origin}/settings?section=plan`);
	});
});
