import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryKv } from "../dev/fake-kv";
import { createWorkerContext, type WorkerContext } from "./worker";

// 本物の Worker で、学習の呼び出しと登録・AI の呼び出しが別々に数えられることを確かめる。

let ctx: WorkerContext;

beforeAll(async () => {
	ctx = await createWorkerContext({
		MEANING_CACHE: createMemoryKv(),
		GOOGLE_TTS_API_KEY: "test-google-key",
	});
});

afterAll(async () => {
	await ctx.cleanup();
});

let googleCalls = 0;

beforeEach(() => {
	// 分の境目をまたぐと数え方が変わるので、時刻を分の途中で止める
	vi.useFakeTimers({
		toFake: ["Date"],
		now: Math.floor(Date.now() / 60_000) * 60_000 + 5_000,
	});
	googleCalls = 0;
	const realFetch = globalThis.fetch;
	vi.stubGlobal("fetch", (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		if (!String(input).startsWith("https://texttospeech.googleapis.com/")) {
			return realFetch(input, init);
		}
		googleCalls += 1;
		return Promise.resolve(Response.json({ audioContent: btoa("mp3") }));
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const setUp = async (email: string) => {
	const { device } = await ctx.signUp(email);
	const response = await device.post("/api/v1/sets", { name: "英単語" });
	const { data } = (await response.json()) as { data: { id: string } };
	return { device, setId: data.id };
};

const repeat = async (times: number, call: (index: number) => Promise<Response>) => {
	const statuses = new Set<number>();
	for (let i = 0; i < times; i++) statuses.add((await call(i)).status);
	return [...statuses];
};

describe("レート制限の枠", () => {
	it("登録などの枠を使い切っても、学習と読み上げは続けられる", async () => {
		const { device, setId } = await setUp("study-after-limit@example.com");

		await repeat(100, () => device.send("/api/v1/sets"));
		const limited = await device.send("/api/v1/sets");

		expect(limited.status).toBe(429);
		expect(await limited.json()).toEqual({ error: "Too Many Requests" });
		expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
		expect((await device.send(`/api/v1/study/${setId}/summary`)).status).toBe(200);
		expect((await device.send(`/api/v1/cards/${setId}`)).status).toBe(200);
		expect((await device.send("/api/v1/tts?text=apple&lang=en")).status).toBe(200);
	});

	it("学習を続けて呼んでも、登録の枠は減らない", async () => {
		const { device, setId } = await setUp("fast-learner@example.com");

		const statuses = await repeat(150, () =>
			device.send(`/api/v1/study/${setId}/summary`),
		);

		expect(statuses).toEqual([200]);
		expect((await device.send("/api/v1/sets")).status).toBe(200);
	});

	it("有料の音声生成は1分に120回まで。作ってある音声はそのあとも返す", async () => {
		const { device } = await setUp("tts-limit@example.com");
		const speak = (text: string) => device.send(`/api/v1/tts?text=${text}&lang=en`);

		const statuses = await repeat(120, (i) => speak(`word${i}`));
		const limited = await speak("another");

		expect(statuses).toEqual([200]);
		expect(limited.status).toBe(429);
		expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
		expect(googleCalls).toBe(120);
		expect((await speak("word0")).status).toBe(200);
		expect(googleCalls).toBe(120);
	});
});
