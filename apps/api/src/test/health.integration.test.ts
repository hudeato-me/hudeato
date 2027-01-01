import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createWorkerContext, type WorkerContext } from "./worker";

let ctx: WorkerContext;
const TOKEN = "monitor-token-for-test";
const withToken = { headers: { Authorization: `Bearer ${TOKEN}` } };

beforeAll(async () => {
	ctx = await createWorkerContext({ HEALTH_CHECK_TOKEN: TOKEN });
});

afterAll(async () => {
	await ctx.cleanup();
});

describe("/health", () => {
	it("誰にでも返すのは、応答していることだけ", async () => {
		const response = await ctx.request("/health");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ status: "ok" });
	});

	it("DB と Redis の状態は、合い言葉が無い・違うと経路ごと見せない", async () => {
		for (const init of [undefined, { headers: { Authorization: "Bearer wrong" } }]) {
			expect((await ctx.request("/health/ready", init)).status).toBe(404);
		}
		const token = ctx.env.HEALTH_CHECK_TOKEN;
		ctx.env.HEALTH_CHECK_TOKEN = "";
		expect(
			(await ctx.request("/health/ready", { headers: { Authorization: "Bearer " } })).status,
		).toBe(404);
		ctx.env.HEALTH_CHECK_TOKEN = token;
	});

	it("合い言葉が合えば、DB と Redis を確かめて返す", async () => {
		const response = await ctx.request("/health/ready", withToken);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			status: "ok",
			checks: { database: "ok", redis: "ok" },
		});
	});

	it("つながらなければ 503 を返し、接続先は応答にもログにも出さない", async () => {
		const errors = vi.spyOn(console, "error").mockImplementation(() => {});
		const original = ctx.env.TURSO_DATABASE_URL;
		ctx.env.TURSO_DATABASE_URL = "file:/nonexistent-dir/secret-location.db";

		const response = await ctx.request("/health/ready", withToken);
		const body = await response.text();
		ctx.env.TURSO_DATABASE_URL = original;

		expect(response.status).toBe(503);
		expect(JSON.parse(body)).toEqual({
			status: "degraded",
			checks: { database: "error", redis: "ok" },
		});
		const logged = JSON.stringify(errors.mock.calls);
		expect(logged).toContain("health.check_failed");
		expect(logged).not.toContain("secret-location");
		errors.mockRestore();
	});
});
